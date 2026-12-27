import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { PHOTO_TYPES } from '@/lib/photo'
import { getObject } from '@/lib/r2'
import { isOwnKey } from '@/lib/storage'

/** Shows a profile photo kept on R2, whose storage is private, to the person it belongs to. */
export const GET = async (_req: Request, { params }: { params: Promise<{ key: string[] }> }) => {
  const { getUser } = getKindeServerSession()
  const user = await getUser()
  if (!user?.id) return new Response('Please sign in again.', { status: 401 })

  const key = (await params).key.join('/')
  if (!isOwnKey('photos', user.id, key)) return new Response('Not found.', { status: 404 })

  const stored = await getObject(key).catch(() => null)
  if (!stored?.ok) return new Response('Not found.', { status: 404 })

  const type = stored.headers.get('content-type') ?? ''
  return new Response(stored.body, {
    headers: {
      // only a picture type is shown as one; anything else is never treated as a page
      'Content-Type': PHOTO_TYPES.includes(type) ? type : 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      // a key is never reused, so the picture never changes; only this person's browser keeps it
      'Cache-Control': 'private, max-age=31536000, immutable',
    },
  })
}
