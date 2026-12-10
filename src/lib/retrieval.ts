// How an answer was produced, saved with it as one text: "full" or "rag:8",
// followed by ";found=..." listing the passages that were searched out and
// ";ms=4200" for how long the answer took (older answers have neither).

export type FoundPassage = {
  /** null for files without pages, such as Word documents */
  page: number | null
  /** only in a chat about several files */
  file?: string
  /** the start of the passage, or the part around the words searched for */
  text: string
  meaning: boolean
  keyword: boolean
  /** 3 strong, 2 good, 1 weak */
  strength: 1 | 2 | 3
}

export const withFound = (method: string, found: FoundPassage[]) =>
  found.length ? `${method};found=${encodeURIComponent(JSON.stringify(found))}` : method

const readFound = (value?: string): FoundPassage[] => {
  if (!value) return []
  try {
    const found = JSON.parse(decodeURIComponent(value))
    return Array.isArray(found) ? found : []
  } catch {
    return []
  }
}

export const withDuration = (method: string, ms: number) =>
  `${method};ms=${Math.max(0, Math.round(ms))}`

export const parseRetrieval = (value: string) => {
  const [method = '', ...rest] = value.split(';')
  const ms = rest.map((part) => /^ms=(\d+)$/.exec(part)?.[1]).find(Boolean)

  return {
    // true when a saved answer was given again
    ...(rest.includes('cached') && { cached: true }),
    found: readFound(rest.find((part) => part.startsWith('found='))?.slice(6)),
    // how many passages were searched out; 0 when the whole text was read
    parts: method.startsWith('rag:') ? Number(method.slice(4)) || 0 : 0,
    ms: ms === undefined ? null : Number(ms),
  }
}

export const formatDuration = (ms: number) => {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}
