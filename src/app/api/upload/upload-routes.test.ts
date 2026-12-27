import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  chooseStorage: vi.fn(),
  isR2Configured: vi.fn(),
  describeObject: vi.fn(),
  deleteObject: vi.fn(),
  getObject: vi.fn(),
  processUpload: vi.fn(),
  savePhoto: vi.fn(),
  after: vi.fn(),
}))
vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({ getKindeServerSession: () => ({ getUser: m.getUser }) }))
vi.mock('next/server', () => ({ after: m.after }))
vi.mock('@/app/api/uploadthing/core', () => ({ processUpload: m.processUpload, savePhoto: m.savePhoto }))
vi.mock('@/lib/r2', () => ({
  isR2Configured: m.isR2Configured,
  signedUploadUrl: async (key: string) => `https://r2.example/${key}?X-Amz-Signature=x`,
  describeObject: m.describeObject,
  deleteObject: m.deleteObject,
  getObject: m.getObject,
}))
vi.mock('@/lib/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/storage')>()),
  chooseStorage: m.chooseStorage,
}))

import { POST as start } from './start/route'
import { POST as finish } from './finish/route'
import { GET as photo } from '../photo/[...key]/route'

const post = (handler: (req: Request) => Promise<Response>, body: object) =>
  handler(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }))
const doc = { kind: 'docs', name: 'report.pdf', size: 1000, type: 'application/pdf' }
const KEY = 'docs/kp_1/0b7a6a4e-3b8e-4c8e-9a51-6f2f0a9b1c2d'
const PHOTO = 'photos/kp_1/0b7a6a4e-3b8e-4c8e-9a51-6f2f0a9b1c2d'

beforeEach(() => {
  vi.resetAllMocks()
  m.getUser.mockResolvedValue({ id: 'kp_1' })
  m.isR2Configured.mockReturnValue(true)
  m.chooseStorage.mockResolvedValue('uploadthing')
  m.deleteObject.mockResolvedValue(undefined)
})

describe('POST /api/upload/start', () => {
  it('needs a signed-in user', async () => {
    m.getUser.mockResolvedValue(null)
    expect((await post(start, doc)).status).toBe(401)
  })

  it('refuses what UploadThing would refuse, before choosing', async () => {
    const big = await post(start, { ...doc, size: 6 * 1024 * 1024 })
    expect(big.status).toBe(400)
    expect((await big.json()).error).toMatch(/over 5 MB/)
    expect((await post(start, { ...doc, name: 'virus.exe' })).status).toBe(400)
    expect((await post(start, { kind: 'photos', name: 'a.svg', size: 10, type: 'image/svg+xml' })).status).toBe(400)
    expect((await post(start, { kind: 'photos', name: 'a.jpg', size: 3 * 1024 * 1024, type: 'image/jpeg' })).status).toBe(400)
    expect(m.chooseStorage).not.toHaveBeenCalled()
  })

  it('sends the page to UploadThing when that is the choice', async () => {
    expect(await (await post(start, doc)).json()).toEqual({ storage: 'uploadthing' })
    expect(m.chooseStorage).toHaveBeenCalledWith(1000)
  })

  it("gives a signed R2 address under a key of the user's own", async () => {
    m.chooseStorage.mockResolvedValue('r2')
    const body = await (await post(start, doc)).json()
    expect(body.storage).toBe('r2')
    expect(body.key).toMatch(/^docs\/kp_1\/[0-9a-f-]{36}$/)
    expect(body.uploadUrl).toContain(body.key)
  })

  it('uses R2 when UploadThing just failed, and says when R2 is not set up', async () => {
    expect((await (await post(start, { ...doc, force: 'r2' })).json()).storage).toBe('r2')
    expect(m.chooseStorage).not.toHaveBeenCalled()
    m.isR2Configured.mockReturnValue(false)
    expect((await post(start, { ...doc, force: 'r2' })).status).toBe(409)
  })
})

describe('POST /api/upload/finish', () => {
  it("does not take in another person's file, or a made-up key", async () => {
    expect((await post(finish, { kind: 'docs', key: KEY.replace('kp_1', 'kp_2'), name: 'a.pdf' })).status).toBe(404)
    expect((await post(finish, { kind: 'docs', key: 'docs/kp_1/../x', name: 'a.pdf' })).status).toBe(404)
    expect(m.describeObject).not.toHaveBeenCalled()
  })

  it('says so when the upload never arrived', async () => {
    m.describeObject.mockResolvedValue(null)
    expect((await post(finish, { kind: 'docs', key: KEY, name: 'a.pdf' })).status).toBe(404)
    expect(m.after).not.toHaveBeenCalled()
  })

  it('reads a document in the background, as for UploadThing', async () => {
    m.describeObject.mockResolvedValue({ size: 1000, type: 'application/pdf' })
    const response = await post(finish, { kind: 'docs', key: KEY, name: 'report.pdf' })
    expect(response.status).toBe(200)
    await m.after.mock.calls[0]![0]()
    expect(m.processUpload).toHaveBeenCalledWith({ userId: 'kp_1', key: KEY, name: 'report.pdf', url: `r2:${KEY}` })
  })

  it('saves a photo, shown through the site', async () => {
    m.describeObject.mockResolvedValue({ size: 50_000, type: 'image/jpeg' })
    expect((await post(finish, { kind: 'photos', key: PHOTO })).status).toBe(200)
    expect(m.savePhoto).toHaveBeenCalledWith('kp_1', `/api/photo/${PHOTO}`)
  })

  it('removes a photo that is not a picture, or too large', async () => {
    m.describeObject.mockResolvedValue({ size: 50_000, type: 'text/html' })
    expect((await post(finish, { kind: 'photos', key: PHOTO })).status).toBe(400)
    m.describeObject.mockResolvedValue({ size: 5 * 1024 * 1024, type: 'image/png' })
    expect((await post(finish, { kind: 'photos', key: PHOTO })).status).toBe(400)
    expect(m.deleteObject).toHaveBeenCalledTimes(2)
    expect(m.savePhoto).not.toHaveBeenCalled()
  })
})

describe('GET /api/photo/...', () => {
  const show = (key: string) => photo(new Request('http://x'), { params: Promise.resolve({ key: key.split('/') }) })

  it("shows a person's own photo, as a picture that is kept", async () => {
    m.getObject.mockResolvedValue(new Response('img', { headers: { 'content-type': 'image/jpeg' } }))
    const response = await show(PHOTO)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/jpeg')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it("never shows another person's photo", async () => {
    expect((await show(PHOTO.replace('kp_1', 'kp_2'))).status).toBe(404)
    expect(m.getObject).not.toHaveBeenCalled()
  })

  it('never shows what is not a picture as one', async () => {
    m.getObject.mockResolvedValue(new Response('<script>', { headers: { 'content-type': 'text/html' } }))
    expect((await show(PHOTO)).headers.get('content-type')).toBe('application/octet-stream')
  })
})
