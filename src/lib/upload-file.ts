// Uploading from the page, to UploadThing or Cloudflare R2 (see storage.ts). The server says
// which; when UploadThing fails anyway, the same file is tried on R2 before giving up.

import type { StorageKind } from './storage'

/** Something to tell the user. In plain words, unless it is UploadThing's own message. */
export class UploadProblem extends Error {
  constructor(message: string, public fromUploadThing = false) {
    super(message)
  }
}

type Plan = { storage: 'uploadthing' } | { storage: 'r2'; key: string; uploadUrl: string }

const NO_OTHER_STORAGE = 409

/**
 * Where to upload. Null when the server could not be asked, so UploadThing is tried as before;
 * a refusal, such as a file too large, is thrown as an UploadProblem.
 */
const plan = async (kind: StorageKind, file: File, force?: 'r2'): Promise<Plan | null> => {
  const response = await fetch('/api/upload/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, name: file.name, size: file.size, type: file.type, force }),
  }).catch(() => null)
  if (!response) return null
  const body = await response.json().catch(() => ({}))
  if (response.ok) return body as Plan
  if (response.status === NO_OTHER_STORAGE || response.status >= 500) return null
  throw new UploadProblem(body.error || 'This file cannot be uploaded.')
}

/** Uploads to R2 with the signed address, then has the server take the file in. */
const sendToR2 = async (kind: StorageKind, file: File, { key, uploadUrl }: { key: string; uploadUrl: string }) => {
  const sent = await fetch(uploadUrl, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  }).catch(() => null)
  if (!sent?.ok) throw new UploadProblem('The upload did not go through. Check your internet and try again.')

  const finished = await fetch('/api/upload/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, key, name: file.name }),
  }).catch(() => null)
  if (!finished?.ok) {
    const body = await finished?.json().catch(() => ({}))
    throw new UploadProblem(body?.error || 'The upload could not be saved. Please try again.')
  }
  return key
}

/**
 * Uploads one file and gives its key. `viaUploadThing` uploads there and gives the key, or
 * undefined when that failed, with `uploadThingError` saying why, which is shown if R2 cannot
 * take the file either.
 */
export const uploadFile = async ({
  kind,
  file,
  viaUploadThing,
  uploadThingError,
}: {
  kind: StorageKind
  file: File
  viaUploadThing: (file: File) => Promise<string | undefined>
  uploadThingError: () => string | undefined
}) => {
  const first = await plan(kind, file)
  if (first?.storage === 'r2') return sendToR2(kind, file, first)

  const key = await viaUploadThing(file)
  if (key) return key

  // UploadThing failed: full, switched off or down, so the file goes to R2 if it is set up
  const fallback = await plan(kind, file, 'r2')
  if (fallback?.storage !== 'r2') throw new UploadProblem(uploadThingError() || 'The upload failed. Please try again.', true)
  return sendToR2(kind, file, fallback)
}
