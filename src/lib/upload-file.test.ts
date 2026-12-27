import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UploadProblem, uploadFile } from './upload-file'

const file = new File(['hello'], 'report.pdf', { type: 'application/pdf' })
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status })

// what each address answers, in turn
let replies: Record<string, (Response | null)[]>
const calls: { url: string; body?: unknown }[] = []
beforeEach(() => {
  calls.length = 0
  replies = {}
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body })
    const reply = replies[url]?.shift()
    if (reply === null || reply === undefined) throw new TypeError('Failed to fetch')
    return reply
  })
})

const r2Plan = { storage: 'r2', key: 'docs/kp_1/k', uploadUrl: 'https://r2.example/put' }
const run = (viaUploadThing: (file: File) => Promise<string | undefined> = vi.fn(async () => 'ut-key'), error = 'UploadThing is full') =>
  uploadFile({ kind: 'docs', file, viaUploadThing, uploadThingError: () => error })

describe('uploadFile', () => {
  it('uses UploadThing when the server says so', async () => {
    replies['/api/upload/start'] = [json({ storage: 'uploadthing' })]
    const viaUploadThing = vi.fn(async () => 'ut-key')
    expect(await run(viaUploadThing)).toBe('ut-key')
    expect(calls.map((c) => c.url)).toEqual(['/api/upload/start'])
  })

  it('uploads to R2 and has the server take it in, when the server says R2', async () => {
    replies['/api/upload/start'] = [json(r2Plan)]
    replies['https://r2.example/put'] = [new Response(null, { status: 200 })]
    replies['/api/upload/finish'] = [json({ ok: true })]
    const viaUploadThing = vi.fn()
    expect(await run(viaUploadThing)).toBe('docs/kp_1/k')
    expect(viaUploadThing).not.toHaveBeenCalled()
    expect(calls[1]!.body).toBe(file)
    expect(calls[2]!.body).toEqual({ kind: 'docs', key: 'docs/kp_1/k', name: 'report.pdf' })
  })

  it('tries R2 when UploadThing fails', async () => {
    replies['/api/upload/start'] = [json({ storage: 'uploadthing' }), json(r2Plan)]
    replies['https://r2.example/put'] = [new Response(null, { status: 200 })]
    replies['/api/upload/finish'] = [json({ ok: true })]
    expect(await run(vi.fn(async () => undefined))).toBe('docs/kp_1/k')
    expect(calls[1]!.body).toMatchObject({ force: 'r2' })
  })

  it("shows UploadThing's reason when R2 is not set up", async () => {
    replies['/api/upload/start'] = [json({ storage: 'uploadthing' }), json({ error: 'No other storage is set up.' }, 409)]
    const failure = await run(vi.fn(async () => undefined)).catch((e) => e)
    expect(failure).toBeInstanceOf(UploadProblem)
    expect(failure.message).toBe('UploadThing is full')
    expect(failure.fromUploadThing).toBe(true)
  })

  it('says why a file is refused, without uploading it anywhere', async () => {
    replies['/api/upload/start'] = [json({ error: 'This file is over 5 MB, the largest that can be uploaded.' }, 400)]
    const viaUploadThing = vi.fn()
    await expect(run(viaUploadThing)).rejects.toThrow('over 5 MB')
    expect(viaUploadThing).not.toHaveBeenCalled()
  })

  it('still uploads to UploadThing when the server cannot be asked where', async () => {
    replies['/api/upload/start'] = [null]
    expect(await run()).toBe('ut-key')
    replies['/api/upload/start'] = [json({}, 500)]
    expect(await run()).toBe('ut-key')
  })

  it('says so plainly when the upload to R2 or taking it in fails', async () => {
    replies['/api/upload/start'] = [json(r2Plan)]
    replies['https://r2.example/put'] = [new Response(null, { status: 403 })]
    await expect(run()).rejects.toThrow('did not go through')

    replies['/api/upload/start'] = [json(r2Plan)]
    replies['https://r2.example/put'] = [new Response(null, { status: 200 })]
    replies['/api/upload/finish'] = [json({ error: 'The upload did not arrive. Please try again.' }, 404)]
    await expect(run()).rejects.toThrow('did not arrive')
  })
})
