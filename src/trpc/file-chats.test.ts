import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  file: { findFirst: vi.fn() },
  chat: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
}))
vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({
  getKindeServerSession: () => ({ getUser: async () => ({ id: 'kp_1' }) }),
}))
vi.mock('@/db', () => ({ db: m }))

import { appRouter } from './index'

const caller = appRouter.createCaller({})
const HASH = 'a'.repeat(64)

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('findDuplicate', () => {
  it("looks only among the user's own files, and not at failed ones", async () => {
    m.file.findFirst.mockResolvedValue({ id: 'f1', name: 'a.pdf' })
    expect(await caller.findDuplicate({ hash: HASH })).toEqual({ id: 'f1', name: 'a.pdf' })
    expect(m.file.findFirst.mock.calls[0]![0].where).toEqual({
      userId: 'kp_1',
      contentHash: HASH,
      uploadStatus: { not: 'FAILED' },
    })
  })

  it('lets the upload go ahead when the lookup fails, as before the column existed', async () => {
    m.file.findFirst.mockRejectedValue(new Error('column "contentHash" does not exist'))
    expect(await caller.findDuplicate({ hash: HASH })).toBeNull()
  })

  it('takes only a real fingerprint', async () => {
    await expect(caller.findDuplicate({ hash: 'not-a-hash' })).rejects.toThrow()
    expect(m.file.findFirst).not.toHaveBeenCalled()
  })
})

describe('getFileChats', () => {
  const file = { id: 'f1', uploadStatus: 'SUCCESS', _count: { messages: 12 } }

  it("lists the file's own chat first, then the later ones about it alone", async () => {
    m.file.findFirst.mockResolvedValue(file)
    m.chat.findMany.mockResolvedValue([
      { id: 'c1', files: [{ id: 'f1' }], _count: { messages: 3 } },
      // a chat with other files too is not one of these
      { id: 'c2', files: [{ id: 'f1' }, { id: 'f2' }], _count: { messages: 9 } },
    ])
    expect(await caller.getFileChats({ fileId: 'f1' })).toEqual({
      fileId: 'f1',
      isReady: true,
      chats: [
        { chatId: null, messages: 12 },
        { chatId: 'c1', messages: 3 },
      ],
    })
    expect(m.file.findFirst.mock.calls[0]![0].where).toEqual({ id: 'f1', userId: 'kp_1' })
  })

  it('finds the file from one of its later chats', async () => {
    m.chat.findFirst.mockResolvedValue({ files: [{ id: 'f1' }] })
    m.file.findFirst.mockResolvedValue(file)
    m.chat.findMany.mockResolvedValue([])
    expect((await caller.getFileChats({ chatId: 'c1' }))?.fileId).toBe('f1')
    expect(m.chat.findFirst.mock.calls[0]![0].where).toEqual({ id: 'c1', userId: 'kp_1' })
  })

  it('has nothing for a chat about several files, or a file of someone else', async () => {
    m.chat.findFirst.mockResolvedValue({ files: [{ id: 'f1' }, { id: 'f2' }] })
    expect(await caller.getFileChats({ chatId: 'c2' })).toBeNull()
    m.file.findFirst.mockResolvedValue(null)
    expect(await caller.getFileChats({ fileId: 'theirs' })).toBeNull()
  })
})

describe('createFileChat', () => {
  it('starts another chat about a ready file of the user', async () => {
    m.file.findFirst.mockResolvedValue({ id: 'f1', uploadStatus: 'SUCCESS' })
    m.chat.create.mockResolvedValue({ id: 'c9' })
    expect(await caller.createFileChat({ fileId: 'f1' })).toEqual({ id: 'c9' })
    expect(m.chat.create.mock.calls[0]![0].data).toEqual({ userId: 'kp_1', files: { connect: { id: 'f1' } } })
  })

  it('refuses a file still being prepared, saying so, and one of someone else', async () => {
    m.file.findFirst.mockResolvedValue({ id: 'f1', uploadStatus: 'PROCESSING' })
    await expect(caller.createFileChat({ fileId: 'f1' })).rejects.toThrow('still being prepared')
    m.file.findFirst.mockResolvedValue(null)
    await expect(caller.createFileChat({ fileId: 'theirs' })).rejects.toThrow()
    expect(m.chat.create).not.toHaveBeenCalled()
  })
})

describe('getChats', () => {
  it('lists only chats about several files', async () => {
    m.chat.findMany.mockResolvedValue([
      { id: 'c1', files: [{ name: 'a' }], _count: { messages: 1 } },
      { id: 'c2', files: [{ name: 'a' }, { name: 'b' }], _count: { messages: 1 } },
    ])
    expect((await caller.getChats()).map((chat) => chat.id)).toEqual(['c2'])
  })
})
