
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
import { SUBSCRIPTIONS_ENABLED } from '@/config/features'
import { absoluteUrl } from "@/lib/utils";
import { deleteStoredCopies } from "@/lib/cleanup";
import { STOPPED } from "@/lib/unanswered";
import { failStuckFiles } from "@/lib/stuck-files";
import { downloadDocuments, isAiConfigured } from "@/lib/indexing";
import { suggestQuestions } from "@/lib/suggestions";
import { matchJob } from "@/lib/job-match";
import { looksLikeResume } from "@/lib/resume";
import { today } from "@/lib/ask";
import { GeminiError } from "@/lib/gemini";
import { limitMessage } from '@/lib/limit-message'
import { todaysUsage } from '@/lib/usage'
import { deletePhoto } from "@/lib/storage";
import { MAX_JOB_LENGTH, MIN_JOB_LENGTH } from "@/config/job-match";
import { MAX_CHAT_FILES, MIN_CHAT_FILES } from "@/config/chat";

// everything but the scanned text, which is large and only the server needs
const FILE_FIELDS = {
  id: true,
  name: true,
  uploadStatus: true,
  processingStage: true,
  failureReason: true,
  url: true,
  key: true,
  createdAt: true,
  updatedAt: true,
  userId: true,
} as const

type NameFilter = {
  contains: string;
  mode: 'insensitive';
};

export const appRouter = router({
  // what has been used of Gemini's free limit today
  getUsage: privateProcedure.query(() => todaysUsage()),
  // back to the letter: an empty value, not null, which would bring back the sign-in account's picture
  removePhoto: privateProcedure.mutation(async ({ ctx }) => {
    const where = { id: ctx.userId }
    const previous = await db.user.findUnique({ where })
    if (!previous) throw new TRPCError({ code: 'NOT_FOUND' })
    await db.user.update({ where, data: { imageUrl: '' } })

    // after the change, so a failed delete never leaves the profile pointing at nothing
    await deletePhoto(previous.imageUrl)
    return { removed: true }
  }),

  // who is signed in, for showing their picture in the chat
  getProfile: privateProcedure.query(async ({ ctx }) => {
    const account = await db.user.findUnique({ where: { id: ctx.userId } })

    return {
      email: String(ctx.user.email ?? ''),
      imageUrl: String(account?.imageUrl ?? ctx.user.picture ?? ''),
    }
  }),

  // Stop was pressed: an answer still being written for this question is not saved
  stopAnswer: privateProcedure
    .input(z.object({ questionId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await db.message.updateMany({
        where: { id: input.questionId, userId: ctx.userId, isUserMessage: true },
        data: { retrieval: STOPPED },
      })
      return { stopped: true }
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
      select: { ...FILE_FIELDS, _count: { select: { messages: true, chats: true } } },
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

  // chats about several files; further chats about one file are listed with that file
  getChats: privateProcedure.query(async ({ ctx }) =>
    (
      await db.chat.findMany({
        where: { userId: ctx.userId },
        orderBy: { createdAt: 'desc' },
        include: {
          files: { select: { name: true } },
          _count: { select: { messages: true } },
        },
      })
    ).filter((chat) => chat.files.length >= MIN_CHAT_FILES)
  ),

  // a file of the user's with exactly these bytes, so it need not be uploaded again
  findDuplicate: privateProcedure
    .input(z.object({ hash: z.string().regex(/^[0-9a-f]{64}$/) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await db.file.findFirst({
          // a failed one is uploaded again, as that is how to try once more
          where: { userId: ctx.userId, contentHash: input.hash, uploadStatus: { not: 'FAILED' } },
          orderBy: { createdAt: 'asc' },
          select: { id: true, name: true, createdAt: true, uploadStatus: true },
        })
      } catch (error) {
        // never a reason not to upload, as before the fingerprint was saved
        console.error('Could not look for the same file', error)
        return null
      }
    }),

  // whether several files just uploaded together have been read yet
  getFilesStatus: privateProcedure
    .input(z.object({ ids: z.array(z.string()).max(MAX_CHAT_FILES) }))
    .query(({ ctx, input }) =>
      db.file.findMany({
        where: { id: { in: input.ids }, userId: ctx.userId },
        select: { id: true, name: true, uploadStatus: true, failureReason: true },
      })
    ),

  // the chats about one file: its own first, then the further ones, oldest first
  getFileChats: privateProcedure
    .input(z.union([z.object({ fileId: z.string().min(1) }), z.object({ chatId: z.string().min(1) })]))
    .query(async ({ ctx, input }) => {
      let fileId: string
      if ('chatId' in input) {
        const chat = await db.chat.findFirst({
          where: { id: input.chatId, userId: ctx.userId },
          select: { files: { select: { id: true } } },
        })
        // a chat about several files has no others to switch to
        if (chat?.files.length !== 1) return null
        fileId = chat.files[0]!.id
      } else {
        fileId = input.fileId
      }

      const file = await db.file.findFirst({
        where: { id: fileId, userId: ctx.userId },
        select: { id: true, uploadStatus: true, _count: { select: { messages: true } } },
      })
      if (!file) return null

      const others = (
        await db.chat.findMany({
          where: { userId: ctx.userId, files: { some: { id: fileId } } },
          orderBy: { createdAt: 'asc' },
          select: { id: true, files: { select: { id: true } }, _count: { select: { messages: true } } },
        })
      ).filter((chat) => chat.files.length === 1)

      return {
        fileId,
        isReady: file.uploadStatus === 'SUCCESS',
        chats: [
          { chatId: null, messages: file._count.messages },
          ...others.map((chat) => ({ chatId: chat.id, messages: chat._count.messages })),
        ],
      }
    }),

  // another chat about one file, which is stored only once
  createFileChat: privateProcedure
    .input(z.object({ fileId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const file = await db.file.findFirst({
        where: { id: input.fileId, userId: ctx.userId },
        select: { id: true, uploadStatus: true },
      })
      if (!file) throw new TRPCError({ code: 'NOT_FOUND' })
      if (file.uploadStatus !== 'SUCCESS') {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'This file is still being prepared. Start a new chat once it is ready.' })
      }
      return db.chat.create({
        data: { userId: ctx.userId, files: { connect: { id: file.id } } },
        select: { id: true },
      })
    }),

  // removes the messages of one conversation; the files stay
  clearMessages: privateProcedure
    // exactly one of the two: with neither, every message of the user would match
    .input(z.union([
      z.object({ fileId: z.string().min(1) }),
      z.object({ chatId: z.string().min(1) }),
    ]))
    .mutation(async ({ ctx, input }) => {
      await db.message.deleteMany({ where: { ...input, userId: ctx.userId } })
    }),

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
      // TEMPORARILY DISABLED: Subscription functionality retained for future use.
      if (!SUBSCRIPTIONS_ENABLED) throw new TRPCError({ code: 'FORBIDDEN', message: 'Subscriptions are turned off.' })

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
        // how much of a large file is prepared for search, when that is known
        chunksDone: file.chunksDone,
        chunksTotal: file.chunksTotal,
      }
    }),
  
  // shown before the first question; an empty list just shows none
  getSuggestedQuestions: privateProcedure
    .input(z.object({ fileId: z.string() }))
    .query(async ({ ctx, input }) => {
      const file = await db.file.findFirst({
        where: { id: input.fileId, userId: ctx.userId, uploadStatus: 'SUCCESS' },
      })
      if (!file) throw new TRPCError({ code: 'NOT_FOUND' })
      if (!isAiConfigured()) return []

      try {
        const documents = await downloadDocuments(file)
        return await suggestQuestions(documents.map((doc) => doc.pageContent).join('\n\n'))
      } catch (error) {
        console.error('Could not suggest questions', error)
        return []
      }
    }),

  // the job match is offered only for resumes
  isResume: privateProcedure
    .input(z.object({ fileId: z.string() }))
    .query(async ({ ctx, input }) => {
      const file = await db.file.findFirst({
        where: { id: input.fileId, userId: ctx.userId, uploadStatus: 'SUCCESS' },
      })
      if (!file) throw new TRPCError({ code: 'NOT_FOUND' })
      // spreadsheets are never resumes
      if (/\.(csv|xlsx)$/i.test(file.name)) return false
      // the name may already settle it, without downloading anything
      if (looksLikeResume('', file.name)) return true

      try {
        const documents = await downloadDocuments(file)
        return looksLikeResume(documents.map((doc) => doc.pageContent).join('\n'), file.name)
      } catch (error) {
        console.error('Could not tell whether the file is a resume', error)
        return false
      }
    }),

  // compares a resume with a pasted job description; nothing is saved
  matchJob: privateProcedure
    .input(z.object({
      fileId: z.string(),
      job: z.string().trim().min(MIN_JOB_LENGTH).max(MAX_JOB_LENGTH),
    }))
    .mutation(async ({ ctx, input }) => {
      const file = await db.file.findFirst({
        where: { id: input.fileId, userId: ctx.userId, uploadStatus: 'SUCCESS' },
      })
      if (!file) throw new TRPCError({ code: 'NOT_FOUND', message: 'File not found.' })

      try {
        const documents = await downloadDocuments(file)
        return await matchJob(documents.map((doc) => doc.pageContent).join('\n\n'), input.job, today())
      } catch (error) {
        console.error('Could not compare with the job', error)
        const isRateLimit = error instanceof GeminiError && error.status === 429
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: isRateLimit
            ? limitMessage(error.message)
            : 'Could not compare them. Please try again.',
        })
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
        select: FILE_FIELDS,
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