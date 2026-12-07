import { db } from '@/db'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { createUploadthing, type FileRouter } from "uploadthing/next"
import { UploadThingError, UTApi } from "uploadthing/server"


import { getUserSubscriptionPlan } from '@/lib/stripe'
import { PLANS } from '@/config/stripe'
import { getExtension } from '@/lib/documents'
import { deleteChunks } from '@/lib/cleanup'
import {
  fitsInOneRequest,
  indexDocuments,
  isAiConfigured,
  loadDocuments,
} from '@/lib/indexing'

const f = createUploadthing()

const middleware = async ({ files }: { files: readonly { name: string }[] }) => {
  if (files.some((file) => !getExtension(file.name))) {
    throw new UploadThingError('Only PDF, DOCX, TXT, CSV and XLSX files are supported.')
  }
  const { getUser } = getKindeServerSession()
  const user = await getUser()
  if (!user || !user.id) throw new UploadThingError('Please sign in again to upload.')
  const subscriptionPlan = await getUserSubscriptionPlan()
  return { subscriptionPlan, userId: user.id}
}

const onUploadComplete = async ({
  metadata,
  file,
}: {
  metadata: Awaited<ReturnType<typeof middleware>>
  file: {
    key: string
    name: string
    ufsUrl: string
  }
  }) => {
  const isFileExist = await db.file.findFirst({
    where: {
      key: file.key,
    },
  })

  if (isFileExist) return

  const createdFile = await db.file.create({
        data: {
          key: file.key,
          name: file.name,
          userId: metadata.userId,
          url: file.ufsUrl,
          uploadStatus: 'PROCESSING',
          processingStage: 'READING',
        },
      })

      try {
        const response = await fetch(file.ufsUrl)
        if (!response.ok) throw new Error(`Download failed (${response.status})`)

        const blob = await response.blob()
        const extension = getExtension(file.name)!

        const { isSubscribed } = metadata.subscriptionPlan
        const plan = PLANS.find((p) => p.name === (isSubscribed ? 'Pro' : 'Free'))!

        // PDFs are limited by page count, other files by amount of text
        const docs = await loadDocuments(blob, file.name)
        const isExceeded =
          extension === 'pdf'
            ? docs.length > plan.pagesPerPdf
            : docs[0]!.pageContent.length > plan.charsPerFile

        if (isExceeded) {
          await db.file.update({
            data: { uploadStatus: 'FAILED' },
            where: { id: createdFile.id },
          })
          return
        }

        // Only large files need to be vectorized and indexed.
        // A failure here still leaves the file viewable; chat retries on the first question.
        if (isAiConfigured() && !fitsInOneRequest(docs)) {
          await db.file.update({
            data: { processingStage: 'INDEXING' },
            where: { id: createdFile.id },
          })
          await indexDocuments(createdFile.id, docs).catch((error) =>
            console.error('Indexing failed for', createdFile.name, error)
          )

          // deleted while it was being indexed: remove what was just added
          if (!(await db.file.findUnique({ where: { id: createdFile.id } }))) {
            await deleteChunks(createdFile.id)
            return
          }
        }

        await db.file.update({
          data: { uploadStatus: 'SUCCESS' },
          where: { id: createdFile.id },
        })
      } catch (error) {
        console.log('File processing failed', error)
        await db.file.update({
          data: { uploadStatus: 'FAILED' },
          where: { id: createdFile.id },
        })
      }
}

export const ourFileRouter = {

  avatarUploader: f({ image: { maxFileSize: '2MB' } })
    .middleware(async () => {
      const { getUser } = getKindeServerSession()
      const user = await getUser()
      if (!user?.id) throw new UploadThingError('Please sign in again.')
      return { userId: user.id }
    })
    .onUploadComplete(async ({ metadata, file }) => {
      const where = { id: metadata.userId }
      const previous = await db.user.findUnique({ where })
      await db.user.update({ where, data: { imageUrl: file.ufsUrl } })

      // remove the replaced picture from storage
      const oldKey = previous?.imageUrl?.split('/f/')[1]
      if (oldKey) {
        await new UTApi()
          .deleteFiles(oldKey)
          .catch((error) => console.error('Could not delete old photo', error))
      }
    }),

  freePlanUploader: f({ blob: { maxFileSize: '4MB' } }, { awaitServerData: false })
    .middleware(middleware)
    .onUploadComplete(onUploadComplete),
  
  proPlanUploader: f({ blob: { maxFileSize: '16MB' } }, { awaitServerData: false })
    .middleware(middleware)
    .onUploadComplete(onUploadComplete),
} satisfies FileRouter
 
export type OurFileRouter = typeof ourFileRouter;