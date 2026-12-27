import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  getUsageInfo: vi.fn(),
  deleteFiles: vi.fn(),
  getObject: vi.fn(),
  deleteObject: vi.fn(),
}))
vi.mock('uploadthing/server', () => ({
  UTApi: class {
    getUsageInfo = m.getUsageInfo
    deleteFiles = m.deleteFiles
  },
}))
vi.mock('./r2', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./r2')>()),
  getObject: m.getObject,
  deleteObject: m.deleteObject,
}))

import {
  chooseStorage,
  countUpload,
  deletePhoto,
  deleteStoredFile,
  forgetUsage,
  isOwnKey,
  newObjectKey,
  openStored,
  r2Address,
  r2KeyOf,
  r2PhotoKeyOf,
} from './storage'

const MB = 1024 * 1024
const GB = 1024 * MB
const R2 = { R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'secret', R2_BUCKET: 'bucket' }
const setEnv = (values: Record<string, string | undefined>) => {
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) vi.stubEnv(name, '')
    else vi.stubEnv(name, value)
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  forgetUsage()
  setEnv({ ...R2, UPLOADTHING_TOKEN: 'token', UPLOADTHING_DISABLED: undefined })
  m.getUsageInfo.mockResolvedValue({ totalBytes: 6 * MB, limitBytes: 2 * GB })
})

describe('chooseStorage', () => {
  it('uses UploadThing while it has room', async () => {
    expect(await chooseStorage(5 * MB)).toBe('uploadthing')
  })

  it('uses R2 when the file would not fit on UploadThing, keeping some room spare', async () => {
    m.getUsageInfo.mockResolvedValue({ totalBytes: 2 * GB - 30 * MB, limitBytes: 2 * GB })
    expect(await chooseStorage(1 * MB)).toBe('uploadthing')
    forgetUsage()
    expect(await chooseStorage(15 * MB)).toBe('r2')
  })

  it('never uses R2 when it is not set up, however full UploadThing is', async () => {
    setEnv({ R2_SECRET_ACCESS_KEY: undefined })
    m.getUsageInfo.mockResolvedValue({ totalBytes: 2 * GB, limitBytes: 2 * GB })
    expect(await chooseStorage(MB)).toBe('uploadthing')
    expect(m.getUsageInfo).not.toHaveBeenCalled()
  })

  it('uses R2 when UploadThing is switched off, or has no key', async () => {
    setEnv({ UPLOADTHING_DISABLED: 'true' })
    expect(await chooseStorage(MB)).toBe('r2')
    setEnv({ UPLOADTHING_DISABLED: undefined, UPLOADTHING_TOKEN: undefined })
    expect(await chooseStorage(MB)).toBe('r2')
  })

  it('tries UploadThing when its usage cannot be looked up, as the page falls back to R2 if it fails', async () => {
    m.getUsageInfo.mockRejectedValue(new Error('down'))
    expect(await chooseStorage(MB)).toBe('uploadthing')
  })

  it('does not wait long for the usage', async () => {
    vi.useFakeTimers()
    m.getUsageInfo.mockReturnValue(new Promise(() => {}))
    const choice = chooseStorage(MB)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(await choice).toBe('uploadthing')
    vi.useRealTimers()
  })

  it('looks the usage up once in a while, counting uploads in between', async () => {
    m.getUsageInfo.mockResolvedValue({ totalBytes: 2 * GB - 40 * MB, limitBytes: 2 * GB })
    expect(await chooseStorage(MB)).toBe('uploadthing')
    countUpload(25 * MB)
    expect(await chooseStorage(MB)).toBe('r2')
    expect(m.getUsageInfo).toHaveBeenCalledTimes(1)
  })
})

describe('keys and addresses', () => {
  it('makes keys that say whose file it is, and accepts only those', () => {
    const key = newObjectKey('docs', 'kp_abc123')
    expect(isOwnKey('docs', 'kp_abc123', key)).toBe(true)
    expect(isOwnKey('docs', 'kp_other', key)).toBe(false)
    expect(isOwnKey('photos', 'kp_abc123', key)).toBe(false)
    expect(isOwnKey('docs', 'kp_abc123', `${key}/../x`)).toBe(false)
    expect(isOwnKey('docs', 'kp_abc123', 'docs/kp_abc123/../kp_other/x')).toBe(false)
  })

  it('tells R2 addresses from UploadThing ones', () => {
    expect(r2KeyOf(r2Address('docs/u/1'))).toBe('docs/u/1')
    expect(r2KeyOf('https://abc.ufs.sh/f/KEY')).toBeNull()
    expect(r2PhotoKeyOf('/api/photo/photos/u/1')).toBe('photos/u/1')
    expect(r2PhotoKeyOf('https://abc.ufs.sh/f/KEY')).toBeNull()
    expect(r2PhotoKeyOf('')).toBeNull()
  })
})

describe('reading and deleting, wherever the file is', () => {
  it('reads an R2 document from R2, and others from their address', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response('ut'))
    vi.stubGlobal('fetch', fetchSpy)
    m.getObject.mockResolvedValue(new Response('r2'))

    expect(await (await openStored({ url: 'r2:docs/u/1' })).text()).toBe('r2')
    expect(m.getObject).toHaveBeenCalledWith('docs/u/1')
    expect(await (await openStored({ url: 'https://abc.ufs.sh/f/K' })).text()).toBe('ut')
    expect(fetchSpy).toHaveBeenCalledWith('https://abc.ufs.sh/f/K', undefined)
    vi.unstubAllGlobals()
  })

  it('deletes from the storage the file is on, and says when that failed', async () => {
    await deleteStoredFile({ url: 'r2:docs/u/1', key: 'docs/u/1' })
    expect(m.deleteObject).toHaveBeenCalledWith('docs/u/1')
    expect(m.deleteFiles).not.toHaveBeenCalled()

    m.deleteFiles.mockResolvedValue({ success: true })
    await deleteStoredFile({ url: 'https://abc.ufs.sh/f/K', key: 'K' })
    expect(m.deleteFiles).toHaveBeenCalledWith('K')

    m.deleteFiles.mockResolvedValue({ success: false })
    await expect(deleteStoredFile({ url: 'https://abc.ufs.sh/f/K', key: 'K' })).rejects.toThrow()
  })

  it('removes an old photo from where it was, and leaves a sign-in picture alone', async () => {
    await deletePhoto('/api/photo/photos/u/1')
    expect(m.deleteObject).toHaveBeenCalledWith('photos/u/1')
    await deletePhoto('https://abc.ufs.sh/f/OLD')
    expect(m.deleteFiles).toHaveBeenCalledWith('OLD')
    m.deleteFiles.mockClear()
    m.deleteObject.mockClear()
    await deletePhoto('https://lh3.googleusercontent.com/a/x')
    await deletePhoto('')
    expect(m.deleteFiles).not.toHaveBeenCalled()
    expect(m.deleteObject).not.toHaveBeenCalled()
  })

  it('never fails over an old photo that could not be deleted', async () => {
    m.deleteObject.mockRejectedValue(new Error('down'))
    await expect(deletePhoto('/api/photo/photos/u/1')).resolves.toBeUndefined()
  })
})
