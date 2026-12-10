import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ getUser: vi.fn(), findFile: vi.fn(), fetch: vi.fn() }))

vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({
  getKindeServerSession: () => ({ getUser: m.getUser }),
}))
vi.mock('@/db', () => ({ db: { file: { findFirst: m.findFile } } }))

import { GET } from './route'

const get = () => GET(new Request('http://x'), { params: Promise.resolve({ id: 'f1' }) })

describe('GET /api/file/[id]', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', m.fetch)
    m.getUser.mockResolvedValue({ id: 'u1' })
    m.findFile.mockResolvedValue({ url: 'https://storage/abc' })
    m.fetch.mockResolvedValue(new Response('<script>hi</script>', { headers: { 'Content-Type': 'text/html' } }))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('needs a signed-in user', async () => {
    m.getUser.mockResolvedValue(null)
    expect((await get()).status).toBe(401)
    expect(m.fetch).not.toHaveBeenCalled()
  })

  it("does not hand out someone else's file", async () => {
    m.findFile.mockResolvedValue(null)
    expect((await get()).status).toBe(404)
    expect(m.findFile.mock.calls[0]![0].where).toEqual({ id: 'f1', userId: 'u1' })
    expect(m.fetch).not.toHaveBeenCalled()
  })

  it('passes the file on, never as a web page', async () => {
    const response = await get()
    expect(await response.text()).toBe('<script>hi</script>')
    expect(response.headers.get('Content-Type')).toBe('application/octet-stream')
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(response.headers.get('Cache-Control')).toMatch(/^private/)
  })

  it('says so when the storage fails or cannot be reached', async () => {
    m.fetch.mockResolvedValue(new Response('no', { status: 404 }))
    expect((await get()).status).toBe(502)
    m.fetch.mockRejectedValue(new Error('offline'))
    expect((await get()).status).toBe(502)
  })
})
