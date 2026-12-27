import { describe, expect, it } from 'vitest'
import { hashBytes, hashFile } from './content-hash'

describe('content hash', () => {
  it('is the standard SHA-256, so browser and server agree', async () => {
    expect(await hashBytes(new TextEncoder().encode('abc').buffer as ArrayBuffer)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    )
  })

  it('is the same for the same bytes whatever the name, and differs for other bytes', async () => {
    const a = await hashFile(new File(['same text'], 'report.pdf'))
    const b = await hashFile(new File(['same text'], 'report (1).pdf'))
    const c = await hashFile(new File(['same text!'], 'report.pdf'))
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })
})
