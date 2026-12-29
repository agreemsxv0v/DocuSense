import { describe, expect, it, vi } from 'vitest'
import { batchText, READ_CHECK_MS, READ_WAIT_MS, uploadBatch, type BatchSteps } from './upload-batch'

const file = (name: string) => new File([name], name)

/** steps where every file is new and is read at once */
const steps = (over: Partial<BatchSteps> = {}): BatchSteps & { log: string[] } => {
  const log: string[] = []
  return {
    log,
    hash: async (f) => `hash-${f.name}`,
    findExisting: async () => null,
    send: async (f) => {
      log.push(`send ${f.name}`)
      return `key-${f.name}`
    },
    findUploaded: async (key) => ({ id: key.replace('key-', 'id-') }),
    statuses: async (ids) => ids.map((id) => ({ id, name: id, uploadStatus: 'SUCCESS' })),
    onProgress: () => {},
    pause: async () => {},
    ...over,
  }
}

describe('uploadBatch', () => {
  it('uploads each file in turn, in the order chosen, and gives the ready ones', async () => {
    const s = steps()
    const result = await uploadBatch([file('a.jpg'), file('b.png'), file('c.pdf')], s)
    expect(s.log).toEqual(['send a.jpg', 'send b.png', 'send c.pdf'])
    expect(result).toEqual({ ready: ['id-a.jpg', 'id-b.png', 'id-c.pdf'], failed: [], isStillReading: false })
  })

  it('does not send a file the user already has, and uses that one', async () => {
    const s = steps({ findExisting: async (hash) => (hash === 'hash-b.png' ? { id: 'old-b' } : null) })
    const { ready } = await uploadBatch([file('a.jpg'), file('b.png')], s)
    expect(s.log).toEqual(['send a.jpg'])
    expect(ready).toEqual(['id-a.jpg', 'old-b'])
  })

  it('counts the same file chosen twice once', async () => {
    const s = steps({ hash: async () => 'same' })
    const { ready } = await uploadBatch([file('a.jpg'), file('a copy.jpg')], s)
    expect(s.log).toEqual(['send a.jpg'])
    expect(ready).toEqual(['id-a.jpg'])
  })

  it('takes at most 10 files', async () => {
    const s = steps()
    await uploadBatch(Array.from({ length: 12 }, (_, i) => file(`${i}.jpg`)), s)
    expect(s.log).toHaveLength(10)
  })

  it('names a file that could not be uploaded, and goes on with the rest', async () => {
    const s = steps({
      send: async (f) => {
        if (f.name === 'b.png') throw new Error('storage full')
        return `key-${f.name}`
      },
    })
    expect(await uploadBatch([file('a.jpg'), file('b.png'), file('c.jpg')], s)).toEqual({
      ready: ['id-a.jpg', 'id-c.jpg'],
      failed: ['b.png'],
      isStillReading: false,
    })
  })

  it('still uploads when the fingerprint or the lookup fails', async () => {
    const s = steps({ hash: async () => { throw new Error('no crypto') }, findExisting: async () => { throw new Error('db') } })
    expect((await uploadBatch([file('a.jpg')], s)).ready).toEqual(['id-a.jpg'])
  })

  it('waits until every file is read, then names the ones that failed', async () => {
    let checks = 0
    const s = steps({
      statuses: async (ids) => {
        checks++
        return ids.map((id, i) => ({
          id,
          name: `name-${id}`,
          uploadStatus: checks < 3 ? 'PROCESSING' : i === 1 ? 'FAILED' : 'SUCCESS',
        }))
      },
    })
    const result = await uploadBatch([file('a.jpg'), file('b.jpg'), file('c.jpg')], s)
    expect(checks).toBe(3)
    expect(result).toEqual({ ready: ['id-a.jpg', 'id-c.jpg'], failed: ['name-id-b.jpg'], isStillReading: false })
  })

  it('treats a file deleted meanwhile as done', async () => {
    const s = steps({ statuses: async () => [{ id: 'id-a.jpg', name: 'a', uploadStatus: 'SUCCESS' }] })
    expect((await uploadBatch([file('a.jpg'), file('b.jpg')], s)).ready).toEqual(['id-a.jpg'])
  })

  it('keeps checking when a check fails', async () => {
    let checks = 0
    const s = steps({
      statuses: async (ids) => {
        if (++checks === 1) throw new Error('offline')
        return ids.map((id) => ({ id, name: id, uploadStatus: 'SUCCESS' }))
      },
    })
    expect((await uploadBatch([file('a.jpg'), file('b.jpg')], s)).ready).toHaveLength(2)
  })

  it('stops waiting after 5 minutes, with the ones read so far', async () => {
    let clock = 0
    const pause = vi.fn(async (ms: number) => {
      clock += ms
    })
    const s = steps({
      now: () => clock,
      pause,
      statuses: async (ids) => ids.map((id, i) => ({ id, name: id, uploadStatus: i === 0 ? 'PROCESSING' : 'SUCCESS' })),
    })
    const result = await uploadBatch([file('a.jpg'), file('b.jpg'), file('c.jpg')], s)
    expect(result).toEqual({ ready: ['id-b.jpg', 'id-c.jpg'], failed: [], isStillReading: true })
    expect(pause).toHaveBeenCalledWith(READ_CHECK_MS)
    expect(clock).toBeGreaterThan(READ_WAIT_MS)
    expect(clock).toBeLessThanOrEqual(READ_WAIT_MS + READ_CHECK_MS)
  })

  it('reports how far it has got, ending reading at 95%', async () => {
    const seen: string[] = []
    const s = steps({ onProgress: (batch, percent) => seen.push(`${batchText(batch)} ${percent}%`) })
    await uploadBatch([file('a.jpg'), file('b.jpg')], s)
    expect(seen).toEqual([
      'Uploading 1 of 2 0%',
      'Uploading 2 of 2 25%',
      'Uploading 2 of 2 50%',
      'Reading the files: 0 of 2 done 50%',
      'Reading the files: 2 of 2 done 95%',
    ])
  })
})

describe('batchText', () => {
  it('says what is happening', () => {
    expect(batchText({ total: 10, uploaded: 3, settled: 0, reading: 0, phase: 'uploading' })).toBe('Uploading 4 of 10')
    expect(batchText({ total: 10, uploaded: 10, settled: 6, reading: 9, phase: 'reading' })).toBe('Reading the files: 6 of 9 done')
    expect(batchText({ total: 10, uploaded: 10, settled: 9, reading: 9, phase: 'opening' })).toBe('Opening the chat')
  })
})
