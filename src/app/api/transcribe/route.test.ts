import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  class GeminiError extends Error {
    constructor(message: string, public status: number) {
      super(message)
    }
  }
  return { GeminiError, getUser: vi.fn(), generateText: vi.fn() }
})

vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({
  getKindeServerSession: () => ({ getUser: m.getUser }),
}))
vi.mock('@/lib/gemini', () => ({ GeminiError: m.GeminiError, generateText: m.generateText }))

import { POST } from './route'
import { encodeWav } from '@/lib/record'
import { MAX_AUDIO_BYTES } from '@/lib/transcribe'

// a second of sound loud enough to be someone speaking
const speech = encodeWav(new Float32Array(16_000).fill(0.2)).buffer as ArrayBuffer

const send = (audio: ArrayBuffer = speech) => POST({ arrayBuffer: async () => audio } as never)

describe('POST /api/transcribe', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('GEMINI_API_KEY', 'key')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.getUser.mockResolvedValue({ id: 'u1' })
    m.generateText.mockResolvedValue(' What is my iron level? \n')
  })

  it('gives back the words', async () => {
    expect(await (await send()).json()).toEqual({ text: 'What is my iron level?' })
  })

  it('gives nothing when nobody spoke', async () => {
    m.generateText.mockResolvedValue('[silence]')
    expect(await (await send()).json()).toEqual({ text: '' })
  })

  it('does not even ask about silence, where Gemini would make words up', async () => {
    const quiet = encodeWav(new Float32Array(16_000).fill(0.001)).buffer as ArrayBuffer
    expect(await (await send(quiet)).json()).toEqual({ text: '' })
    expect(m.generateText).not.toHaveBeenCalled()
  })

  it('is only for signed-in users', async () => {
    m.getUser.mockResolvedValue(null)
    expect((await send()).status).toBe(401)
    expect(m.generateText).not.toHaveBeenCalled()
  })

  it('refuses an empty or oversized recording', async () => {
    expect((await send(new ArrayBuffer(0))).status).toBe(400)
    expect((await send(new ArrayBuffer(MAX_AUDIO_BYTES + 1))).status).toBe(413)
    expect(m.generateText).not.toHaveBeenCalled()
  })

  it('says when the free limit is used up', async () => {
    m.generateText.mockRejectedValue(new m.GeminiError('quota', 429))
    const response = await send()
    expect(response.status).toBe(429)
    expect(await response.text()).toMatch(/free Gemini limit/)
  })
})
