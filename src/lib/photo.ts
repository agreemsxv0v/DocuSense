// A profile photo is made small in the browser before it is uploaded: a phone photo of
// several megabytes becomes a picture of a few dozen kilobytes, which is all a small
// round avatar needs, and the upload limit is then almost never reached.

/** The server's limit, which the picture sent must stay under. */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024
/** A larger original is still made small first; past this it is not worth reading. */
export const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024
/** The longest side of the picture sent. An avatar is shown at most 32 px, so this is plenty for sharp screens. */
export const PHOTO_SIDE = 512

export const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

/** Why a chosen file cannot be used, or null when it can be tried. */
export const checkPhoto = (file: { type: string; size: number }) => {
  // the file window only suggests images: "All files" lets anything through
  if (!file.type.startsWith('image/')) return 'Choose a PNG, JPEG, WebP or GIF image.'
  if (file.size > MAX_ORIGINAL_BYTES) return 'Choose a photo under 25 MB.'
  return null
}

/** The size to draw a picture at: no side longer than `side`, never larger than it was. */
export const fitWithin = (width: number, height: number, side = PHOTO_SIDE) => {
  const scale = Math.min(1, side / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/**
 * Which file to upload: the original when it is already small enough and of a kind the server takes
 * (an animated GIF stays animated), otherwise the made-small copy. Null when neither can be sent.
 */
export const pickUpload = <T extends { type: string; size: number }>(original: T, smaller: T | null) => {
  const originalFits = PHOTO_TYPES.includes(original.type) && original.size <= MAX_PHOTO_BYTES
  if (original.type === 'image/gif' && originalFits) return original
  if (smaller && smaller.size <= MAX_PHOTO_BYTES && (!originalFits || smaller.size < original.size)) return smaller
  return originalFits ? original : null
}

/** What to tell the user when the upload fails, in place of the upload service's own wording. */
export const photoErrorMessage = (message = '') => {
  const text = message.toLowerCase()
  if (text.includes('sign in')) return 'Please sign in again, then try once more.'
  if (/size|too large|exceed/.test(text)) return 'This photo is too large. Choose one under 2 MB.'
  if (/type|mime|not allowed|invalid file/.test(text)) return 'Choose a PNG, JPEG, WebP or GIF image.'
  if (/fetch|network|offline|timed? ?out/.test(text)) return 'No connection to the server. Check your internet and try again.'
  return 'Something went wrong. Please try again.'
}

/**
 * The storage key of a photo uploaded here, or null for anything else, such as the
 * picture of a Google account, which is not ours to delete.
 */
export const storedPhotoKey = (url: string | null | undefined) => {
  if (!url) return null
  try {
    const { hostname, pathname } = new URL(url)
    if (hostname !== 'utfs.io' && !hostname.endsWith('.ufs.sh')) return null
    const key = pathname.split('/f/')[1]
    return key ? decodeURIComponent(key) : null
  } catch {
    return null
  }
}
