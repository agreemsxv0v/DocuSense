// Embeddings that are saved, so that unchanged passages cost nothing the next time.
// It stands in for the real embed, so it must import nothing from the app: that
// would load the very module it is standing in for, and wait for itself.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const SAVED = path.join(__dirname, '.embeddings.json')

/** The real embed, remembering what it has done and waiting out the per-minute limit. */
export const savingEmbed = (real: typeof import('@/lib/gemini')) => {
  const saved: Record<string, number[]> = existsSync(SAVED) ? JSON.parse(readFileSync(SAVED, 'utf8')) : {}
  const key = (type: string, text: string) => createHash('sha256').update(`${type}\n${text}`).digest('hex')

  const embed: typeof real.embed = async (texts, type, isUrgent) => {
    const missing = texts.filter((text) => !saved[key(type, text)])
    for (let attempt = 1; missing.length; attempt++) {
      try {
        const vectors = await real.embed(missing, type, isUrgent)
        missing.forEach((text, i) => (saved[key(type, text)] = vectors[i]!))
        writeFileSync(SAVED, JSON.stringify(saved))
        if (missing.length > 1) process.stderr.write(`embedded ${missing.length}\n`)
        break
      } catch (error) {
        // a search that fails would read the whole file, and spoil the score
        const isLimit = String((error as Error).message).includes('429')
        const limit = String((error as Error).message).match(/"quotaId":\s*"(\w+)"/)?.[1]
        process.stderr.write(`embedding refused (${limit ?? (error as Error).message.slice(0, 200)}), attempt ${attempt}\n`)
        if (!isLimit || attempt >= 8) throw error
        await new Promise((resolve) => setTimeout(resolve, 30_000))
      }
    }
    return texts.map((text) => saved[key(type, text)]!)
  }
  return embed
}
