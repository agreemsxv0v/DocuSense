// Cloudflare R2, the storage used when UploadThing cannot take a file (see storage.ts).
// It speaks the S3 protocol, so requests are signed the AWS way. The bucket stays private:
// the browser uploads with a short-lived signed address, and only this server reads.

import { AwsClient } from 'aws4fetch'

/** How long a signed upload address works, in seconds: enough for a slow connection. */
const UPLOAD_LINK_SECONDS = 600

const settings = () => ({
  accountId: process.env.R2_ACCOUNT_ID,
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  bucket: process.env.R2_BUCKET,
})

/** True when all four R2 settings are there; until then nothing goes to R2. */
export const isR2Configured = () => Object.values(settings()).every(Boolean)

const client = () => {
  const { accessKeyId, secretAccessKey } = settings()
  return new AwsClient({ accessKeyId: accessKeyId!, secretAccessKey: secretAccessKey!, service: 's3', region: 'auto' })
}

/** The address of one stored object. Keys are made here, of letters, digits, "-", "_" and "/". */
export const objectUrl = (key: string) => {
  const { accountId, bucket } = settings()
  return `https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`
}

/** An address the browser can upload one file to, with PUT, for a few minutes. */
export const signedUploadUrl = async (key: string) => {
  const url = new URL(objectUrl(key))
  url.searchParams.set('X-Amz-Expires', String(UPLOAD_LINK_SECONDS))
  const signed = await client().sign(new Request(url, { method: 'PUT' }), { aws: { signQuery: true } })
  return signed.url
}

/** The object's size and type, or null when there is none under that key. */
export const describeObject = async (key: string) => {
  const response = await client().fetch(objectUrl(key), { method: 'HEAD' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`R2 could not describe the file (${response.status})`)
  return {
    size: Number(response.headers.get('content-length') ?? 0),
    type: response.headers.get('content-type') ?? '',
  }
}

/** The stored file, as a response to read or pass on. */
export const getObject = (key: string) => client().fetch(objectUrl(key), { cache: 'no-store' })

/** Removes a stored file. Removing one that is not there is not an error. */
export const deleteObject = async (key: string) => {
  const response = await client().fetch(objectUrl(key), { method: 'DELETE' })
  if (!response.ok && response.status !== 404) throw new Error(`R2 could not delete the file (${response.status})`)
}
