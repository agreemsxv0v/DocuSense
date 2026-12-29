import { db } from '@/db'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { createUploadthing, type FileRouter } from "uploadthing/next"
import { UploadThingError } from "uploadthing/server"
import { countUpload, deletePhoto, openStored } from "@/lib/storage"
import { hashBytes } from "@/lib/content-hash"


import { FIRST_SLICE, REQUEST_BUDGET_MS } from '@/config/large-index'
import { formatCount, MAX_PDF_CHARS, MAX_PDF_PAGES, MAX_TEXT_CHARS, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '@/config/limits'
import { getExtension, isImageExtension, SUPPORTED_TYPES_TEXT } from '@/lib/documents'
import { PARTLY_INDEXED } from '@/lib/file-state'
import { deleteChunks } from '@/lib/cleanup'
import {
  countPdfPages,
  documentsFromPages,
  documentsFromPicture,
  imageTypeOf,
  looksScanned,
  PAGE_BREAK,
  ScanError,
  transcribeImage,
  transcribePdf,
} from '@/lib/ocr'
import {
  indexDocuments,
  indexingPlan,
  loadDocuments,
} from '@/lib/indexing'
import { continueIndexing } from '@/lib/large-index'

const f = createUploadthing()

// UploadThing only accepts sizes like 4MB or 8MB, so the route allows 8MB and the exact
// limit is checked here, before the file is accepted. The limit is the same for everyone.
export const middleware = async ({ files }: { files: readonly { name: string; size?: number }[] }) => {
  if (files.some((file) => (file.size ?? 0) > MAX_UPLOAD_BYTES)) {
    throw new UploadThingError(`This file is over ${MAX_UPLOAD_MB} MB, the largest that can be uploaded.`)
  }
  if (files.some((file) => !getExtension(file.name))) {
    throw new UploadThingError(`Only ${SUPPORTED_TYPES_TEXT} files are supported.`)
  }
  const { getUser } = getKindeServerSession()
  const user = await getUser()
  if (!user || !user.id) throw new UploadThingError('Please sign in again to upload.')
  return { userId: user.id }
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
    size?: number
  }
  }) => {
  countUpload(file.size ?? 0)
  await processUpload({ userId: metadata.userId, key: file.key, name: file.name, url: file.ufsUrl })
}

/**
 * Saves an uploaded document and reads it, wherever it was stored: `url` is its saved
 * address (see lib/storage.ts). Checks what the upload could not, such as the real size.
 */
export const processUpload = async (file: { userId: string; key: string; name: string; url: string }) => {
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
          userId: file.userId,
          url: file.url,
          uploadStatus: 'PROCESSING',
          processingStage: 'READING',
        },
      })

      try {
        const response = await openStored(file)
        if (!response.ok) throw new Error(`Download failed (${response.status})`)

        const blob = await response.blob()
        const extension = getExtension(file.name)!

        // from the bytes that arrived, so the same file uploaded again is found; never a reason to fail
        await hashBytes(await blob.arrayBuffer())
          .then((contentHash) => db.file.updateMany({ where: { id: createdFile.id }, data: { contentHash } }))
          .catch((error) => console.error('Could not save the file fingerprint', error))

        // the size the browser reported can be wrong, so the real one is checked, for every type
        if (blob.size > MAX_UPLOAD_BYTES) {
          await db.file.update({
            data: {
              uploadStatus: 'FAILED',
              failureReason: `It is ${(blob.size / (1024 * 1024)).toFixed(1)} MB. The largest that can be uploaded is ${MAX_UPLOAD_MB} MB.`,
            },
            where: { id: createdFile.id },
          })
          return
        }

        // PDFs are limited by page count (and, below, by text), other files by amount of text
        let docs = await loadDocuments(blob, file.name)
        let extractedText: string | undefined
        const length = docs[0]?.pageContent.length ?? 0
        let problem = ''

        let pageCount = docs.length
        if (extension === 'pdf') {
          pageCount = await countPdfPages(blob).catch(() => docs.length)
        }

        if (isImageExtension(extension)) {
          // what the bytes are, not what the name says: Gemini is only sent a real picture
          const type = imageTypeOf(new Uint8Array(await blob.slice(0, 16).arrayBuffer()))
          if (!type) {
            problem = 'This is not a JPG, PNG or WEBP picture, or it is damaged.'
          } else if (!process.env.GEMINI_API_KEY) {
            problem = 'Pictures cannot be read right now.'
          } else {
            await db.file.update({
              data: { processingStage: 'PICTURE' },
              where: { id: createdFile.id },
            })
            extractedText = await transcribeImage(blob, type)
            docs = documentsFromPicture(extractedText)
          }
        } else if (extension === 'pdf' && pageCount > MAX_PDF_PAGES) {
          problem = `It has ${formatCount(pageCount)} pages. A PDF can have up to ${formatCount(MAX_PDF_PAGES)}.`
        } else if (extension !== 'pdf' && length > MAX_TEXT_CHARS) {
          problem = `It has ${formatCount(length)} characters. A file can have up to ${formatCount(MAX_TEXT_CHARS)}.`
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

        // after reading, so that a scan counts by the text found in it
        if (!problem && extension === 'pdf') {
          const chars = docs.reduce((total, doc) => total + doc.pageContent.length, 0)
          if (chars > MAX_PDF_CHARS) {
            problem = `It has ${formatCount(chars)} characters of text. A PDF can have up to ${formatCount(MAX_PDF_CHARS)}, about ${formatCount(Math.round(MAX_PDF_CHARS / 2_500))} pages of ordinary text.`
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
        // false when indexing stopped part way: the file can be opened, but is not shown as fully ready
        let isIndexed = true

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

          // only a first slice: the file can be used after about a minute instead of after all of it
          // is embedded, and the rest follows from the page and from questions
          // (the progress is saved with the file, which is how the page shows it and takes it up again)
          await continueIndexing({
            file: { id: createdFile.id },
            documents: docs,
            budgetMs: REQUEST_BUDGET_MS,
            upTo: FIRST_SLICE,
            // nobody waits for an answer here, so a rate limit is waited out
            isUrgent: false,
            onBatch: keepAlive,
          })
            .then((result) => {
              isIndexed = result.isComplete
              if (result.error) console.error('Indexing failed for', createdFile.name, result.error)
            })
            .catch((error) => {
              isIndexed = false
              console.error('Indexing failed for', createdFile.name, error)
            })

          if (await dropIfDeleted(createdFile.id)) return
        }

        await db.file.update({
          data: {
            uploadStatus: 'SUCCESS',
            // the step that was shown while working is cleared; chat finishes a partial index
            processingStage: isIndexed ? null : PARTLY_INDEXED,
            ...(extractedText ? { extractedText } : {}),
          },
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

/** Makes a stored picture the user's photo, and removes the one it replaces, wherever that was kept. */
export const savePhoto = async (userId: string, address: string) => {
  const where = { id: userId }
  const previous = await db.user.findUnique({ where })
  await db.user.update({ where, data: { imageUrl: address } })
  // after the change, so a failed delete never leaves the profile pointing at nothing
  await deletePhoto(previous?.imageUrl)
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
      countUpload(file.size)
      await savePhoto(metadata.userId, file.ufsUrl)
    }),

  documentUploader: f({ blob: { maxFileSize: '8MB' } }, { awaitServerData: false })
    .middleware(middleware)
    .onUploadComplete(onUploadComplete),
} satisfies FileRouter
 
export type OurFileRouter = typeof ourFileRouter;