// The fingerprint of a file's bytes, the same in the browser and on the server, so a file
// uploaded again can be recognised before it is sent.

/** SHA-256 of the bytes, as 64 hex digits. */
export const hashBytes = async (bytes: ArrayBuffer) => {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * The fingerprint of a chosen file, or null where the browser cannot make one (pages over plain
 * http, as when testing on a phone), when the file is then simply uploaded.
 */
export const hashFile = async (file: Blob) => {
  if (!globalThis.crypto?.subtle) return null
  try {
    return await hashBytes(await file.arrayBuffer())
  } catch {
    return null
  }
}
