import { db } from '@/db'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { createUploadthing, type FileRouter } from "uploadthing/next"
import { UploadThingError } from "uploadthing/server"

import { PDFLoader } from "langchain/document_loaders/fs/pdf"
import { OpenAIEmbeddings } from 'langchain/embeddings/openai'
import { PineconeStore } from 'langchain/vectorstores/pinecone'

import { pinecone } from '@/lib/pinecone';
import { getUserSubscriptionPlan } from '@/lib/stripe'
import { PLANS } from '@/config/stripe'
import { extractText, getExtension } from '@/lib/documents'
import { Document } from 'langchain/document'
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter'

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
        let docs: Document[]
        let isExceeded: boolean

        if (extension === 'pdf') {
          docs = await new PDFLoader(blob).load()
          isExceeded = docs.length > plan.pagesPerPdf
        } else {
          const text = await extractText(blob, extension)
          isExceeded = text.length > plan.charsPerFile
          docs = isExceeded
            ? []
            : await new RecursiveCharacterTextSplitter({
                chunkSize: 2000,
                chunkOverlap: 200,
              }).createDocuments([text])
        }

        if (isExceeded) {
          await db.file.update({
            data: { uploadStatus: 'FAILED' },
            where: { id: createdFile.id },
          })
          return
        }

        // vectorize and index entire document
        // Skipped until both keys are set: the file can be viewed, but not chatted with.
        if (process.env.OPENAI_API_KEY && process.env.PINECONE_API_KEY) {
          const pineconeIndex = pinecone.Index('docusense')

          const embeddings = new OpenAIEmbeddings({
            openAIApiKey: process.env.OPENAI_API_KEY,
          })

          await PineconeStore.fromDocuments(docs, embeddings, {
            pineconeIndex,
            namespace: createdFile.id,
          })
        } else {
          console.log('AI keys not set: skipping indexing for', createdFile.name)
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

  freePlanUploader: f({ blob: { maxFileSize: '4MB' } })
    .middleware(middleware)
    .onUploadComplete(onUploadComplete),
  
  proPlanUploader: f({ blob: { maxFileSize: '16MB' } })
    .middleware(middleware)
    .onUploadComplete(onUploadComplete),
} satisfies FileRouter
 
export type OurFileRouter = typeof ourFileRouter;