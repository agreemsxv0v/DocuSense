import { db } from '@/db'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { openStored } from '@/lib/storage'

// seconds a hosted request may run
export const maxDuration = 60

/**
 * Passes a stored file on to its owner. Some networks reach the file storage very
 * slowly while they reach this site fine, so the viewer asks here instead.
 */
export const GET = async (
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) => {
  const { getUser } = getKindeServerSession()
  const user = await getUser()
  if (!user?.id) return new Response('Please sign in again.', { status: 401 })

  const { id } = await params
  const file = await db.file.findFirst({
    where: { id, userId: user.id },
    select: { url: true },
  })
  if (!file) return new Response('File not found.', { status: 404 })

  const stored = await openStored(file, { cache: 'no-store' }).catch((error) => {
    console.error('Could not reach the file storage', error)
    return null
  })
  if (!stored?.ok) return new Response('Could not get the file.', { status: 502 })

  return new Response(stored.body, {
    headers: {
      // what is inside was chosen by whoever uploaded it, so the browser must
      // never show it as a page of this site
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment',
      'X-Content-Type-Options': 'nosniff',
      // a stored file never changes; only this person's browser may keep it
      'Cache-Control': 'private, max-age=3600',
    },
  })
}
