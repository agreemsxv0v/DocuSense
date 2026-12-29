import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { z } from 'zod'
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '@/config/limits'
import { getExtension, SUPPORTED_TYPES_TEXT } from '@/lib/documents'
import { MAX_PHOTO_BYTES, PHOTO_TYPES } from '@/lib/photo'
import { isR2Configured, signedUploadUrl } from '@/lib/r2'
import { chooseStorage, newObjectKey } from '@/lib/storage'

const Body = z.object({
  kind: z.enum(['docs', 'photos']),
  name: z.string().min(1).max(255),
  size: z.number().int().nonnegative(),
  type: z.string().max(100).default(''),
  /** UploadThing just failed with this file, so R2 is wanted whatever the usage says */
  force: z.literal('r2').optional(),
})

/**
 * Says where a file is to be uploaded. For R2 it also gives a signed address to upload it to,
 * after the same checks UploadThing makes, so a file refused there is refused here as well.
 */
export const POST = async (req: Request) => {
  const { getUser } = getKindeServerSession()
  const user = await getUser()
  if (!user?.id) return Response.json({ error: 'Please sign in again to upload.' }, { status: 401 })

  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'That upload could not be understood.' }, { status: 400 })
  const { kind, name, size, type, force } = parsed.data

  if (kind === 'docs') {
    if (size > MAX_UPLOAD_BYTES) {
      return Response.json({ error: `This file is over ${MAX_UPLOAD_MB} MB, the largest that can be uploaded.` }, { status: 400 })
    }
    if (!getExtension(name)) {
      return Response.json({ error: `Only ${SUPPORTED_TYPES_TEXT} files are supported.` }, { status: 400 })
    }
  } else {
    if (size > MAX_PHOTO_BYTES) return Response.json({ error: 'This photo is too large. Choose one under 2 MB.' }, { status: 400 })
    if (!PHOTO_TYPES.includes(type)) return Response.json({ error: 'Choose a PNG, JPEG, WebP or GIF image.' }, { status: 400 })
  }

  if (force && !isR2Configured()) {
    // nowhere else to go: the page shows UploadThing's own error
    return Response.json({ error: 'No other storage is set up.' }, { status: 409 })
  }
  const storage = force ?? (await chooseStorage(size))
  if (storage === 'uploadthing') return Response.json({ storage })

  const key = newObjectKey(kind, user.id)
  return Response.json({ storage, key, uploadUrl: await signedUploadUrl(key) })
}
