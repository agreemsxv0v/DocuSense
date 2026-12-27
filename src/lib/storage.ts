// Where uploaded files are kept. UploadThing comes first; Cloudflare R2 takes over when
// UploadThing is nearly full, has been switched off, or fails (the page then tries R2).
// A file stays wherever it was put, and its saved address says which:
// - documents on R2 have the address "r2:<key>", which only this server can read
// - photos on R2 are shown through this site, at "/api/photo/<key>"
// - anything else is an UploadThing address

import { UTApi } from 'uploadthing/server'
import { deleteObject, getObject, isR2Configured } from './r2'
import { storedPhotoKey } from './photo'

export type StorageKind = 'docs' | 'photos'
export type Storage = 'uploadthing' | 'r2'

const R2_ADDRESS = 'r2:'
export const PHOTO_ROUTE = '/api/photo/'

// usage is looked up at most this often, as every upload asks
const USAGE_FRESH_MS = 5 * 60_000
// room kept free, as others may upload between two lookups
const SAFETY_BYTES = 20 * 1024 * 1024
// a slow answer about usage must not hold up an upload: UploadThing is then tried, and R2 if that fails
const USAGE_TIMEOUT_MS = 3_000

let usage: { at: number; usedBytes: number; limitBytes: number } | null = null

/** For tests: forget the usage looked up last. */
export const forgetUsage = () => {
  usage = null
}

const lookUpUsage = async () => {
  if (usage && Date.now() - usage.at < USAGE_FRESH_MS) return usage
  const info = await Promise.race([
    new UTApi().getUsageInfo(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Usage lookup timed out')), USAGE_TIMEOUT_MS)),
  ])
  usage = { at: Date.now(), usedBytes: info.totalBytes, limitBytes: info.limitBytes }
  return usage
}

/** Where a new file of this size goes. */
export const chooseStorage = async (size: number): Promise<Storage> => {
  if (!isR2Configured()) return 'uploadthing'
  // switched off on purpose, or never set up
  if (process.env.UPLOADTHING_DISABLED === 'true' || !process.env.UPLOADTHING_TOKEN) return 'r2'
  try {
    const { usedBytes, limitBytes } = await lookUpUsage()
    return usedBytes + size + SAFETY_BYTES > limitBytes ? 'r2' : 'uploadthing'
  } catch (error) {
    console.error('Could not look up UploadThing usage', error)
    return 'uploadthing'
  }
}

/** Counts a file just put on UploadThing, so the next choice does not wait for a lookup to see it. */
export const countUpload = (size: number) => {
  if (usage) usage.usedBytes += size
}

/** The saved address of a document kept on R2. */
export const r2Address = (key: string) => `${R2_ADDRESS}${key}`

/** The R2 key of a saved document address, or null for one on UploadThing. */
export const r2KeyOf = (address: string) => (address.startsWith(R2_ADDRESS) ? address.slice(R2_ADDRESS.length) : null)

/** The R2 key of a saved photo address, or null for one elsewhere. */
export const r2PhotoKeyOf = (address: string | null | undefined) =>
  address?.startsWith(PHOTO_ROUTE) ? decodeURIComponent(address.slice(PHOTO_ROUTE.length)) : null

/** A new key for one user's file, which says whose it is. */
export const newObjectKey = (kind: StorageKind, userId: string) => `${kind}/${userId}/${crypto.randomUUID()}`

/** True when the key is one made for this user and kind, so nobody can claim another's file. */
export const isOwnKey = (kind: StorageKind, userId: string, key: string) =>
  new RegExp(`^${kind}/${userId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/[0-9a-f-]{36}$`).test(key)

/** Opens a stored document, wherever it is kept. */
export const openStored = (file: { url: string }, init?: RequestInit) => {
  const key = r2KeyOf(file.url)
  return key ? getObject(key) : fetch(file.url, init)
}

/** Removes a stored document, wherever it is kept. Throws if that fails, so it can be tried again. */
export const deleteStoredFile = async (file: { url: string; key: string }) => {
  const key = r2KeyOf(file.url)
  if (key) return deleteObject(key)
  const result = await new UTApi().deleteFiles(file.key)
  if (!result.success) throw new Error('Could not delete the stored file')
}

/** Removes a replaced or removed profile photo, wherever it was kept. Never throws. */
export const deletePhoto = async (address: string | null | undefined) => {
  const onR2 = r2PhotoKeyOf(address)
  const onUploadThing = storedPhotoKey(address)
  try {
    if (onR2) await deleteObject(onR2)
    else if (onUploadThing) await new UTApi().deleteFiles(onUploadThing)
  } catch (error) {
    console.error('Could not delete the old photo', error)
  }
}
