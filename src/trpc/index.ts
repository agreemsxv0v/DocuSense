
import {getKindeServerSession} from "@kinde-oss/kinde-auth-nextjs/server";
import { privateProcedure, publicProcedure, router } from './trpc';
import { TRPCError } from '@trpc/server';
import { db } from '@/db';
import {z} from 'zod'
import { INFINITE_QUERY_LIMIT } from "@/config/infinite-query";

import {
  getUserSubscriptionPlan,
  stripe,
} from '@/lib/stripe'
import { PLANS } from '@/config/stripe'
import { absoluteUrl } from "@/lib/utils";
import { deleteStoredCopies } from "@/lib/cleanup";
import { MAX_CHAT_FILES, MIN_CHAT_FILES } from "@/config/chat";

type NameFilter = {
  contains: string;
  mode: 'insensitive';
};

// the server stops after 5 minutes, so a file with no progress for this long has stopped
const STUCK_AFTER_MS = 10 * 60 * 1000

const failStuckFiles = (userId: string) => {
  const stuck = {
    userId,
    uploadStatus: 'PROCESSING' as const,
    updatedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) },
  }

  return db.$transaction([
    // it was read fine, and chat finishes the indexing on the first question
    db.file.updateMany({
      where: { ...stuck, processingStage: 'INDEXING' },
      data: { uploadStatus: 'SUCCESS' },
    }),
    db.file.updateMany({
      where: stuck,
      data: {
        uploadStatus: 'FAILED',
        failureReason: 'Processing stopped. Delete it and upload it again.',
      },
    }),
  ])
}

export const appRouter = router({
  // who is signed in, for showing their picture in the chat
  getProfile: privateProcedure.query(async ({ ctx }) => {
    const account = await db.user.findUnique({ where: { id: ctx.userId } })

    return {
      email: String(ctx.user.email ?? ''),
      imageUrl: String(account?.imageUrl ?? ctx.user.picture ?? ''),
    }
  }),

  authCallback: publicProcedure.query(async() => {
    const { getUser } = getKindeServerSession()

    //TODO: down line I did changes

    const user = await getUser()

    if (!user || !user.id || !user.email) throw new TRPCError({ code: 'UNAUTHORIZED' })

    // check if the user is in the database
    const dbUser = await db.user.findFirst({
      where: {
        id: user.id,
      },
    })

    if (!dbUser) {
      // create user in db
      await db.user.create({
        data: {
          id: user.id,
          email: user.email,
        },
      })
    }
    
    return { success: true }
  }),
  
  getUserFiles: privateProcedure
  .input(z.object({
    query: z.string().optional(),
  }))
  .query(async ({ ctx, input }) => {
    const { userId } = ctx;
    const { query } = input;

    let whereCondition: {
      userId: string;
      name?: NameFilter;
    } = {
      userId,
    };

    if (query) {
      const lowercaseQuey = query.toLowerCase();

      whereCondition = {
        ...whereCondition,
        name: {
          contains: lowercaseQuey,
          mode: 'insensitive',
        },
      };
    }

    await failStuckFiles(userId)

    return await db.file.findMany({
      where: whereCondition,
      include: { _count: { select: { messages: true, chats: true } } },
    });
  }),

  createChat: privateProcedure
    .input(z.object({ fileIds: z.array(z.string()).max(MAX_CHAT_FILES) }))
    .mutation(async ({ ctx, input }) => {
      const ids = Array.from(new Set(input.fileIds))
      const files = await db.file.findMany({
        where: { id: { in: ids }, userId: ctx.userId, uploadStatus: 'SUCCESS' },
        select: { id: true },
      })

      if (ids.length < MIN_CHAT_FILES || files.length !== ids.length) {
        throw new TRPCError({ code: 'BAD_REQUEST' })
      }

      return db.chat.create({
        data: { userId: ctx.userId, files: { connect: files } },
      })
    }),

  getChats: privateProcedure.query(({ ctx }) =>
    db.chat.findMany({
      where: { userId: ctx.userId },
      orderBy: { createdAt: 'desc' },
      include: {
        files: { select: { name: true } },
        _count: { select: { messages: true } },
      },
    })
  ),

  deleteChat: privateProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // its messages go with it
      const { count } = await db.chat.deleteMany({
        where: { id: input.id, userId: ctx.userId },
      })
      if (!count) throw new TRPCError({ code: 'NOT_FOUND' })
    }),

  createStripeSession: privateProcedure.mutation(async ({ ctx }) => {
      const { userId } = ctx

      const billingUrl = absoluteUrl('/dashboard/billing')

      if (!userId)
        throw new TRPCError({ code: 'UNAUTHORIZED' })

      const dbUser = await db.user.findFirst({
        where: {
          id: userId,
        },
      })

      if (!dbUser)
        throw new TRPCError({ code: 'UNAUTHORIZED' })

      const subscriptionPlan = await getUserSubscriptionPlan()

      if (
        subscriptionPlan.isSubscribed &&
        dbUser.stripeCustomerId
      ) {
        const stripeSession =
          await stripe.billingPortal.sessions.create({
            customer: dbUser.stripeCustomerId,
            return_url: billingUrl,
          })

        return { url: stripeSession.url }
      }

      const stripeSession =
        await stripe.checkout.sessions.create({
          success_url: billingUrl,
          cancel_url: billingUrl,
          payment_method_types: ['card'],
          mode: 'subscription',
          billing_address_collection: 'auto',
          line_items: [
            {
              price: PLANS.find(
                (plan) => plan.name === 'Pro'
              )?.price.priceIds.test,
              quantity: 1,
            },
          ],
          metadata: {
            userId: userId,
          },
        })

      return { url: stripeSession.url }
    }
  ),

  getFileMessages: privateProcedure
    .input(
      z.object({
        limit: z.number().min(1).max(100).nullish(),
        cursor: z.string().nullish(),
        fileId: z.string().optional(),
        chatId: z.string().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const { userId } = ctx
      const { fileId, chatId, cursor } = input
      const limit = input.limit ?? INFINITE_QUERY_LIMIT

      if (Boolean(fileId) === Boolean(chatId)) {
        throw new TRPCError({ code: 'BAD_REQUEST' })
      }

      const owner = chatId
        ? await db.chat.findFirst({ where: { id: chatId, userId } })
        : await db.file.findFirst({ where: { id: fileId, userId } })

      if (!owner) throw new TRPCError({ code: 'NOT_FOUND' })

      const messages = await db.message.findMany({
        take: limit + 1,
        where: chatId ? { chatId } : { fileId },
        orderBy: {
          createdAt: 'desc',
        },
        cursor: cursor ? { id: cursor } : undefined,
        select: {
          id: true,
          isUserMessage: true,
          createdAt: true,
          text: true,
          retrieval: true,
        },
      })

      let nextCursor: typeof cursor | undefined = undefined
      if (messages.length > limit) {
        const nextItem = messages.pop()
        nextCursor = nextItem?.id
      }

      return {
        messages,
        nextCursor,
      }
    }),

  getFileUploadStatus: privateProcedure
    .input(z.object({ fileId: z.string() }))
    .query(async ({ input, ctx }) => {
      await failStuckFiles(ctx.userId)

      const file = await db.file.findFirst({
        where: {
          id: input.fileId,
          userId: ctx.userId,
        },
      })

      if (!file) return { status: 'PENDING' as const }

      return {
        status: file.uploadStatus,
        stage: file.processingStage,
        reason: file.failureReason,
      }
    }),
  
  getFile: privateProcedure
    .input(z.object({ key: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const {userId} = ctx
    
      const file = await db.file.findFirst({
        where: {
          key: input.key,
          userId,
        },
      })
      if (!file) throw new TRPCError({ code: 'NOT_FOUND' })
      return file
  }),

  deleteFile: privateProcedure.input(
    z.object({id: z.string()})
  ).mutation(async({ctx, input}) => {
    const { userId } = ctx
    
    const file = await db.file.findFirst({
      where: {
        id: input.id,
        userId,
      }
    })
    if (!file) throw new TRPCError({ code: 'NOT_FOUND' })
    
    // copies elsewhere go first: if that fails, the user can try again
    await deleteStoredCopies(file)
    await db.$transaction([
      db.message.deleteMany({ where: { fileId: file.id } }),
      db.file.delete({ where: { id: file.id } }),
      // chats keep their other files; one left with none is removed
      db.chat.deleteMany({ where: { userId, files: { none: {} } } }),
    ])
    return file
  }),
});

export type AppRouter = typeof appRouter;