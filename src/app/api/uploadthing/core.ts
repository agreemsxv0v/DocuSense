import { db } from '@/db'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { createUploadthing, type FileRouter } from "uploadthing/next"
import { UploadThingError, UTApi } from "uploadthing/server"


import { getUserSubscriptionPlan } from '@/lib/stripe'
import { PLANS } from '@/config/stripe'
import { getExtension } from '@/lib/documents'
import { deleteChunks } from '@/lib/cleanup'
import {
  countPdfPages,
  documentsFromPages,
  looksScanned,
  PAGE_BREAK,
  ScanError,
  transcribePdf,
} from '@/lib/ocr'
import {
  indexDocuments,
  indexingPlan,
  loadDocuments,
} from '@/lib/indexing'

const f = createUploadthing()

export const middleware = async ({ files }: { files: readonly { name: string; size?: number }[] }) => {
  if (files.some((file) => !getExtension(file.name))) {
    throw new UploadThingError('Only PDF, DOCX, TXT, CSV and XLSX files are supported.')
  }
  const { getUser } = getKindeServerSession()
  const user = await getUser()
  if (!user || !user.id) throw new UploadThingError('Please sign in again to upload.')
  const subscriptionPlan = await getUserSubscriptionPlan()
  return { subscriptionPlan, userId: user.id}
}

// UploadThing only accepts sizes like 4MB or 8MB, so the route allows 8MB and the exact limit is checked here
export const FREE_MAX_MB = 5

export const freeMiddleware = async (options: Parameters<typeof middleware>[0]) => {
  if (options.files.some((file) => (file.size ?? 0) > FREE_MAX_MB * 1024 * 1024)) {
    throw new UploadThingError(`This file is over ${FREE_MAX_MB} MB, the limit of the Free plan.`)
  }
  return middleware(options)
}

// the page picks the route, so the server has to check it
export const proMiddleware = async (options: Parameters<typeof middleware>[0]) => {
  const metadata = await middleware(options)
  if (!metadata.subscriptionPlan.isSubscribed) {
    throw new UploadThingError('Files this large need the Pro plan.')
  }
  return metadata
}

/** True when the file was deleted meanwhile, after removing what was just indexed. */
const dropIfDeleted = async (fileId: string) => {
  if (await db.file.findUnique({ where: { id: fileId } })) return false
  await deleteChunks(fileId)
  return true
}

export const onUploadComplete = async ({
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
        let docs = await loadDocuments(blob, file.name)
        let extractedText: string | undefined
        const length = docs[0]?.pageContent.length ?? 0
        let problem = ''

        let pageCount = docs.length
        if (extension === 'pdf') {
          pageCount = await countPdfPages(blob).catch(() => docs.length)
        }

        if (extension === 'pdf' && pageCount > plan.pagesPerPdf) {
          problem = `It has ${pageCount} pages. Your plan allows ${plan.pagesPerPdf} per PDF.`
        } else if (extension !== 'pdf' && length > plan.charsPerFile) {
          problem = `It has ${length.toLocaleString('en-US')} characters. Your plan allows ${plan.charsPerFile.toLocaleString('en-US')}.`
        } else if (
          extension === 'pdf' &&
          looksScanned(docs.filter((doc) => doc.pageContent.trim()).length, pageCount)
        ) {
          if (!process.env.GEMINI_API_KEY) {
            problem = 'No text was found. This looks like a scan, which cannot be read right now.'
          } else {
            await db.file.update({
              data: { processingStage: 'OCR' },
              where: { id: createdFile.id },
            })
            const pages = await transcribePdf(blob, pageCount)
            docs = documentsFromPages(pages)
            extractedText = pages.join(PAGE_BREAK)
          }
        }

        if (!problem && !docs.some((doc) => doc.pageContent.trim())) {
          problem = 'No text could be read. The pages may be blank or too unclear.'
        }

        if (problem) {
          await db.file.update({
            data: { uploadStatus: 'FAILED', failureReason: problem },
            where: { id: createdFile.id },
          })
          return
        }

        // Large files can only be used once indexed. A failure here still leaves the
        // file viewable; chat retries on the first question.
        const indexing = indexingPlan(docs, file.name)

        if (indexing === 'required') {
          await db.file.update({
            data: { processingStage: 'INDEXING' },
            where: { id: createdFile.id },
          })
          // each batch moves updatedAt, which shows the work is still going
          const keepAlive = () =>
            db.file.updateMany({
              where: { id: createdFile.id },
              data: { processingStage: 'INDEXING' },
            })

          await indexDocuments(createdFile.id, docs, false, keepAlive).catch((error) =>
            console.error('Indexing failed for', createdFile.name, error)
          )

          if (await dropIfDeleted(createdFile.id)) return
        }

        await db.file.update({
          data: { uploadStatus: 'SUCCESS', ...(extractedText ? { extractedText } : {}) },
          where: { id: createdFile.id },
        })

        // Mid-size files can be used straight away, as the whole text goes to the
        // model. Indexing them now means later questions search instead, which
        // finds details more reliably. If this is cut short, questions still work.
        if (indexing === 'background') {
          try {
            await indexDocuments(createdFile.id, docs)
            await dropIfDeleted(createdFile.id)
          } catch (error) {
            console.error('Background indexing failed for', createdFile.name, error)
          }
        }
      } catch (error) {
        console.log('File processing failed', error)
        const busy = /\b429\b/.test(String((error as Error)?.message))
        await db.file.update({
          data: {
            uploadStatus: 'FAILED',
            failureReason:
              error instanceof ScanError
                ? error.message
                : busy
                  ? 'The reader is busy right now. Please try again in a few minutes.'
                  : 'It could not be read. It may be damaged or password-protected.',
          },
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

  freePlanUploader: f({ blob: { maxFileSize: '8MB' } }, { awaitServerData: false })
    .middleware(freeMiddleware)
    .onUploadComplete(onUploadComplete),
  
  proPlanUploader: f({ blob: { maxFileSize: '16MB' } }, { awaitServerData: false })
    .middleware(proMiddleware)
    .onUploadComplete(onUploadComplete),
} satisfies FileRouter
 
export type OurFileRouter = typeof ourFileRouter;