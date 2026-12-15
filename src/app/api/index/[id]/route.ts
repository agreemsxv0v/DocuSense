import { indexStep } from '@/lib/index-step'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { NextRequest } from 'next/server'

// seconds a hosted request may run; one step prepares as many pieces as fit in less than that
export const maxDuration = 300

/** Prepares more of a large file for search. The open page asks again until it says the file is ready. */
export const POST = async (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { getUser } = getKindeServerSession()
  const user = await getUser()
  if (!user?.id) return new Response('Please sign in again.', { status: 401 })

  const { id } = await params
  try {
    const step = await indexStep(user.id, id)
    if (step.state === 'missing') return new Response('File not found.', { status: 404 })
    return Response.json(step)
  } catch (error) {
    console.error('Could not prepare the file', error)
    return Response.json({ state: 'error', retryAfterMs: 30_000 }, { status: 500 })
  }
}
