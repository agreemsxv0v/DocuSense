// How an answer was produced, saved with it as one text: "full" or "rag:8",
// followed by ";ms=4200" for how long the answer took (older answers have no time).

export const withDuration = (method: string, ms: number) =>
  `${method};ms=${Math.max(0, Math.round(ms))}`

export const parseRetrieval = (value: string) => {
  const [method = '', ...rest] = value.split(';')
  const ms = rest.map((part) => /^ms=(\d+)$/.exec(part)?.[1]).find(Boolean)

  return {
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
