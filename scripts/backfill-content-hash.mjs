// One-time: adds the fingerprint (SHA-256) to files uploaded before it was saved, so uploading
// one of them again is recognised. Safe to run again: only files without one are read.
// Run from the project folder, after `npx prisma db push`:
//   node --env-file=.env scripts/backfill-content-hash.mjs

import { createHash } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { AwsClient } from 'aws4fetch'

const db = new PrismaClient()

// a file kept on Cloudflare R2 has the address "r2:<key>", which needs the R2 keys to read
const download = async (url) => {
  if (!url.startsWith('r2:')) return fetch(url)
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env
  const r2 = new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: 's3', region: 'auto' })
  const key = url.slice(3).split('/').map(encodeURIComponent).join('/')
  return r2.fetch(`https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}/${key}`)
}

const files = await db.file.findMany({ where: { contentHash: null }, select: { id: true, url: true } })
console.log(`${files.length} file(s) without a fingerprint`)

let done = 0
for (const file of files) {
  try {
    const response = await download(file.url)
    if (!response.ok) throw new Error(`download failed (${response.status})`)
    const contentHash = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex')
    await db.file.update({ where: { id: file.id }, data: { contentHash } })
    done++
  } catch (error) {
    // names are left out, so nothing of what was uploaded is printed
    console.error(`file ${file.id}: ${error.message}`)
  }
}
console.log(`fingerprinted ${done} of ${files.length}`)
await db.$disconnect()
