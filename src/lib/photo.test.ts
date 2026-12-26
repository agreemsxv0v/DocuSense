import { describe, expect, it } from 'vitest'
import { checkPhoto, fitWithin, MAX_PHOTO_BYTES, photoErrorMessage, pickUpload, storedPhotoKey } from './photo'

const MB = 1024 * 1024
const file = (type: string, size: number) => ({ type, size })

describe('checkPhoto', () => {
  it('takes any image, including large phone photos and HEIC, which are made small first', () => {
    for (const f of [file('image/jpeg', 4 * MB), file('image/png', 100), file('image/heic', 3 * MB), file('image/gif', MB)]) {
      expect(checkPhoto(f), f.type).toBeNull()
    }
  })

  it('refuses what is not an image', () => {
    expect(checkPhoto(file('application/pdf', 1000))).toMatch(/PNG, JPEG/)
    expect(checkPhoto(file('', 1000))).toMatch(/PNG, JPEG/)
  })

  it('refuses an image too large to read', () => {
    expect(checkPhoto(file('image/jpeg', 30 * MB))).toMatch(/25 MB/)
  })
})

describe('fitWithin', () => {
  it('makes the longest side 512 and keeps the shape', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 512, height: 384 })
    expect(fitWithin(3024, 4032)).toEqual({ width: 384, height: 512 })
  })

  it('never makes a picture larger', () => {
    expect(fitWithin(200, 100)).toEqual({ width: 200, height: 100 })
  })
})

describe('pickUpload', () => {
  const small = file('image/jpeg', 60_000)

  it('sends the small copy of a large photo', () => {
    expect(pickUpload(file('image/jpeg', 4 * MB), small)).toBe(small)
  })

  it('sends the small copy of a format the server may not take', () => {
    expect(pickUpload(file('image/heic', 1 * MB), small)).toBe(small)
  })

  it('keeps a small original when the copy is no smaller', () => {
    const original = file('image/png', 20_000)
    expect(pickUpload(original, small)).toBe(original)
  })

  it('keeps an animated GIF that fits', () => {
    const gif = file('image/gif', MB)
    expect(pickUpload(gif, small)).toBe(gif)
  })

  it('sends the original when it could not be read but fits', () => {
    const original = file('image/webp', MB)
    expect(pickUpload(original, null)).toBe(original)
  })

  it('sends nothing when the photo could not be made small enough', () => {
    expect(pickUpload(file('image/jpeg', 4 * MB), null)).toBeNull()
    expect(pickUpload(file('image/heic', MB), null)).toBeNull()
    expect(pickUpload(file('image/jpeg', 4 * MB), file('image/jpeg', MAX_PHOTO_BYTES + 1))).toBeNull()
  })
})

describe('photoErrorMessage', () => {
  it('says plainly what went wrong', () => {
    expect(photoErrorMessage('Invalid config: FileSizeMismatch')).toMatch(/under 2 MB/)
    expect(photoErrorMessage('Invalid config: InvalidFileType')).toMatch(/PNG, JPEG/)
    expect(photoErrorMessage('Failed to fetch')).toMatch(/internet/)
    expect(photoErrorMessage('Please sign in again.')).toMatch(/sign in again/)
  })

  it('never shows the service wording for anything else', () => {
    expect(photoErrorMessage('UploadThingError: INTERNAL_SERVER_ERROR')).toBe('Something went wrong. Please try again.')
    expect(photoErrorMessage(undefined)).toBe('Something went wrong. Please try again.')
  })
})

describe('storedPhotoKey', () => {
  it('finds the key of a photo uploaded here', () => {
    expect(storedPhotoKey('https://abc123.ufs.sh/f/KEY_1.jpg')).toBe('KEY_1.jpg')
    expect(storedPhotoKey('https://utfs.io/f/KEY_2')).toBe('KEY_2')
  })

  it('leaves alone a picture from elsewhere, an empty value and a broken address', () => {
    expect(storedPhotoKey('https://lh3.googleusercontent.com/a/f/xyz')).toBeNull()
    expect(storedPhotoKey('https://gravatar.com/avatar/abc')).toBeNull()
    expect(storedPhotoKey('')).toBeNull()
    expect(storedPhotoKey(null)).toBeNull()
    expect(storedPhotoKey('not a url')).toBeNull()
    expect(storedPhotoKey('https://abc.ufs.sh/f/')).toBeNull()
  })
})
