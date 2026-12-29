// Choosing several files at once: up to 10 in one chat, and checking whether they have been read.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  file: { findMany: vi.fn() },
  chat: { create: vi.fn() },
}))
vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({
  getKindeServerSession: () => ({ getUser: async () => ({ id: 'kp_1' }) }),
}))
vi.mock('@/db', () => ({ db: m }))

import { MAX_CHAT_FILES, MAX_FILES_AT_ONCE } from '@/config/chat'
import { appRouter } from './index'

const caller = appRouter.createCaller({})
const ids = (n: number) => Array.from({ length: n }, (_, i) => `f${i + 1}`)

beforeEach(() => vi.resetAllMocks())

describe('the limits', () => {
  it('is 10 files in one chat, and 10 chosen at once', () => {
    expect(MAX_CHAT_FILES).toBe(10)
    expect(MAX_FILES_AT_ONCE).toBe(10)
  })
})

describe('createChat', () => {
  it('takes 10 ready files of the user', async () => {
    m.file.findMany.mockResolvedValue(ids(10).map((id) => ({ id })))
    m.chat.create.mockResolvedValue({ id: 'c1' })
    expect(await caller.createChat({ fileIds: ids(10) })).toEqual({ id: 'c1' })
    expect(m.file.findMany.mock.calls[0]![0].where).toEqual({ id: { in: ids(10) }, userId: 'kp_1', uploadStatus: 'SUCCESS' })
  })

  it('refuses 11', async () => {
    await expect(caller.createChat({ fileIds: ids(11) })).rejects.toThrow()
    expect(m.chat.create).not.toHaveBeenCalled()
  })

  it('refuses a file that is not ready or not the user’s', async () => {
    m.file.findMany.mockResolvedValue(ids(2).map((id) => ({ id })))
    await expect(caller.createChat({ fileIds: ids(3) })).rejects.toThrow()
    expect(m.chat.create).not.toHaveBeenCalled()
  })
})

describe('getFilesStatus', () => {
  it("looks only at the user's own files, and says how each is doing", async () => {
    const files = [{ id: 'f1', name: 'a.jpg', uploadStatus: 'PROCESSING', failureReason: null }]
    m.file.findMany.mockResolvedValue(files)
    expect(await caller.getFilesStatus({ ids: ['f1', 'f2'] })).toEqual(files)
    expect(m.file.findMany.mock.calls[0]![0].where).toEqual({ id: { in: ['f1', 'f2'] }, userId: 'kp_1' })
  })

  it('takes at most 10', async () => {
    await expect(caller.getFilesStatus({ ids: ids(11) })).rejects.toThrow()
    expect(m.file.findMany).not.toHaveBeenCalled()
  })
})
