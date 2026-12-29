import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { after } from 'next/server'
import { z } from 'zod'
import { processUpload, savePhoto } from '@/app/api/uploadthing/core'
import { getExtension, SUPPORTED_TYPES_TEXT } from '@/lib/documents'
import { MAX_PHOTO_BYTES, PHOTO_TYPES } from '@/lib/photo'
import { deleteObject, describeObject, isR2Configured } from '@/lib/r2'
import { isOwnKey, PHOTO_ROUTE, r2Address } from '@/lib/storage'

// seconds a hosted request may run; reading and indexing a large file is slow
export const maxDuration = 300

const Body = z.object({
  kind: z.enum(['docs', 'photos']),
  key: z.string().max(200),
  name: z.string().min(1).max(255).optional(),
})

/**
 * Called by the page once a file is uploaded to R2: does what UploadThing does when a file
 * arrives there. A document is then read in the background, while the page waits for it.
 */
export const POST = async (req: Request) => {
  const { getUser } = getKindeServerSession()
  const user = await getUser()
  if (!user?.id) return Response.json({ error: 'Please sign in again to upload.' }, { status: 401 })
  if (!isR2Configured()) return Response.json({ error: 'No other storage is set up.' }, { status: 409 })

  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'That upload could not be understood.' }, { status: 400 })
  const { kind, key, name } = parsed.data
  // only a key made for this person, so nobody can claim another's file
  if (!isOwnKey(kind, user.id, key)) return Response.json({ error: 'File not found.' }, { status: 404 })

  const stored = await describeObject(key)
  if (!stored) return Response.json({ error: 'The upload did not arrive. Please try again.' }, { status: 404 })

  if (kind === 'photos') {
    // the browser said what it was sending, but checking costs nothing
    if (stored.size > MAX_PHOTO_BYTES || !PHOTO_TYPES.includes(stored.type)) {
      await deleteObject(key).catch(() => {})
      return Response.json({ error: 'Choose a PNG, JPEG, WebP or GIF image under 2 MB.' }, { status: 400 })
    }
    await savePhoto(user.id, `${PHOTO_ROUTE}${key}`)
    return Response.json({ ok: true })
  }

  if (!name || !getExtension(name)) {
    await deleteObject(key).catch(() => {})
    return Response.json({ error: `Only ${SUPPORTED_TYPES_TEXT} files are supported.` }, { status: 400 })
  }
  // the real size and everything else is checked while reading, as for UploadThing
  after(() => processUpload({ userId: user.id, key, name, url: r2Address(key) }))
  return Response.json({ ok: true, key })
}
