import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveFile } from './save-file'

describe('saveFile', () => {
  const click = vi.fn()
  const share = vi.fn()

  const device = ({ isTouch, canShare = true }: { isTouch: boolean; canShare?: boolean }) => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: isTouch }) })
    vi.stubGlobal('navigator', { share, canShare: () => canShare })
  }
  const save = () => saveFile('a,b', 'text/csv', 'x.csv')

  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('document', {
      createElement: () => ({ click, remove: () => {} }),
      body: { appendChild: () => {} },
    })
    URL.createObjectURL = () => 'blob:x'
    URL.revokeObjectURL = () => {}
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('downloads on a computer', async () => {
    device({ isTouch: false })
    await save()
    expect(click).toHaveBeenCalled()
    expect(share).not.toHaveBeenCalled()
  })

  it('opens the share menu on a phone', async () => {
    device({ isTouch: true })
    await save()
    expect(share.mock.calls[0]![0].files[0].name).toBe('x.csv')
    expect(click).not.toHaveBeenCalled()
  })

  it('does nothing more when the menu is closed', async () => {
    device({ isTouch: true })
    share.mockRejectedValue(Object.assign(new Error('closed'), { name: 'AbortError' }))
    await save()
    expect(click).not.toHaveBeenCalled()
  })

  it('downloads when the phone cannot share files, or sharing fails', async () => {
    device({ isTouch: true, canShare: false })
    await save()
    device({ isTouch: true })
    share.mockRejectedValue(Object.assign(new Error('no'), { name: 'NotAllowedError' }))
    await save()
    expect(click).toHaveBeenCalledTimes(2)
  })
})
