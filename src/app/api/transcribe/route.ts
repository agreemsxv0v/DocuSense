import { GeminiError } from '@/lib/gemini'
import { limitMessage } from '@/lib/limit-message'
import { MAX_AUDIO_BYTES, transcribe } from '@/lib/transcribe'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { NextRequest } from 'next/server'

export const maxDuration = 60

export const POST = async (req: NextRequest) => {
  // endpoint for turning a recorded question into text

  const { getUser } = getKindeServerSession()
  const user = await getUser()
  if (!user?.id) {
    return new Response('Sign in to use the microphone in this browser.', { status: 401 })
  }

  if (!process.env.GEMINI_API_KEY) {
    return new Response('The microphone needs GEMINI_API_KEY in .env.', { status: 503 })
  }

  const audio = await req.arrayBuffer()
  if (!audio.byteLength) return new Response('Nothing was recorded.', { status: 400 })
  if (audio.byteLength > MAX_AUDIO_BYTES) {
    return new Response('That recording is too long.', { status: 413 })
  }

  try {
    return Response.json({ text: await transcribe(audio) })
  } catch (error) {
    console.error('Could not write down the recording', error)
    const isRateLimit = error instanceof GeminiError && error.status === 429
    return new Response(
      isRateLimit
        ? limitMessage(error.message)
        : 'Could not turn your voice into text. Please try again.',
      { status: isRateLimit ? 429 : 502 }
    )
  }
}
