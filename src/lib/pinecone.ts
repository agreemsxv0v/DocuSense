import { Pinecone } from '@pinecone-database/pinecone'

export const pinecone = new Pinecone({
    apiKey: process.env.PINECONE_API_KEY || 'not-configured',
    environment: 'gcp-starter',
})
