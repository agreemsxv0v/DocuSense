// Several files chosen together: each is uploaded in turn, then all are waited for until read,
// so that one chat about them can open. The steps are passed in, so this can run in a test.

import { MAX_FILES_AT_ONCE } from '@/config/chat'

/** How far a batch has got. */
export type Batch = {
  total: number
  uploaded: number
  /** of those being read, how many are done (ready or failed) */
  settled: number
  reading: number
  phase: 'uploading' | 'reading' | 'opening'
}

/** What a batch of files is doing, in words. */
export const batchText = ({ total, uploaded, settled, reading, phase }: Batch) =>
  phase === 'uploading'
    ? `Uploading ${Math.min(uploaded + 1, total)} of ${total}`
    : phase === 'reading'
      ? `Reading the files: ${settled} of ${reading} done`
      : 'Opening the chat'

// how long the files may take to be read before the chat opens without the slow ones
export const READ_WAIT_MS = 5 * 60_000
export const READ_CHECK_MS = 2_500

export type BatchSteps = {
  /** the fingerprint of the bytes, or null when it cannot be made */
  hash: (file: File) => Promise<string | null>
  /** a file of the user's with these bytes, which is then not uploaded again */
  findExisting: (hash: string) => Promise<{ id: string } | null>
  /** stores the file and gives its key; throws when it cannot */
  send: (file: File) => Promise<string | undefined>
  /** the saved file, once its record exists */
  findUploaded: (key: string) => Promise<{ id: string }>
  statuses: (ids: string[]) => Promise<{ id: string; name: string; uploadStatus: string }[]>
  onProgress: (batch: Batch, percent: number) => void
  now?: () => number
  pause?: (ms: number) => Promise<void>
}

/**
 * Uploads the files and waits until they are read. `ready` are the ones a chat can use;
 * `failed` names the ones that cannot be used; `isStillReading` when some took too long.
 */
export const uploadBatch = async (files: File[], steps: BatchSteps) => {
  const now = steps.now ?? Date.now
  const pause = steps.pause ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))

  const chosen = files.slice(0, MAX_FILES_AT_ONCE)
  const total = chosen.length
  let batch: Batch = { total, uploaded: 0, settled: 0, reading: 0, phase: 'uploading' }
  steps.onProgress(batch, 0)

  const ids: string[] = []
  const failed: string[] = []
  const hashes = new Set<string>()

  for (let i = 0; i < total; i++) {
    const file = chosen[i]!
    try {
      const hash = await steps.hash(file).catch(() => null)
      // the same file chosen twice counts once
      if (!hash || !hashes.has(hash)) {
        if (hash) hashes.add(hash)
        const existing = hash ? await steps.findExisting(hash).catch(() => null) : null
        if (existing) ids.push(existing.id)
        else {
          const key = await steps.send(file)
          if (key) ids.push((await steps.findUploaded(key)).id)
          else failed.push(file.name)
        }
      }
    } catch {
      failed.push(file.name)
    }
    batch = { ...batch, uploaded: i + 1 }
    steps.onProgress(batch, Math.round(((i + 1) / total) * 50))
  }

  // reading takes a while, most of all for pictures and scans
  const unique = Array.from(new Set(ids))
  batch = { ...batch, phase: 'reading', reading: unique.length }
  steps.onProgress(batch, 50)

  const started = now()
  let ready: string[] = []
  let isStillReading = false
  while (unique.length) {
    const found = await steps.statuses(unique).catch(() => null)
    if (found) {
      ready = found.filter((file) => file.uploadStatus === 'SUCCESS').map((file) => file.id)
      const broken = found.filter((file) => file.uploadStatus === 'FAILED')
      // one that is gone was deleted meanwhile
      const gone = unique.filter((id) => !found.some((file) => file.id === id)).length
      const settled = ready.length + broken.length + gone
      batch = { ...batch, settled }
      steps.onProgress(batch, 50 + Math.round((settled / unique.length) * 45))
      if (settled === unique.length) {
        failed.push(...broken.map((file) => file.name))
        break
      }
    }
    if (now() - started > READ_WAIT_MS) {
      isStillReading = true
      break
    }
    await pause(READ_CHECK_MS)
  }

  return { ready, failed, isStillReading }
}
