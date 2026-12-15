// How an answer was produced, saved with it as one text: "full" or "rag:8",
// followed by ";found=..." listing the passages that were searched out and
// ";ms=4200" for how long the answer took (older answers have neither).

import { isModelChoice, type AnsweringModel } from './models'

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

/** `isFallback` when this model answered because the chosen one could not. */
export const withModel = (method: string, model: AnsweringModel, isFallback = false) =>
  `${method};model=${model}${isFallback ? ';fallback' : ''}`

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

/** Says how much of the files was prepared for search when the answer was made, as "partial=60/434". */
export const withPartial = (method: string, partial: { name?: string; done: number; total: number }[]) => {
  if (!partial.length) return method
  const done = partial.reduce((sum, p) => sum + p.done, 0)
  const total = partial.reduce((sum, p) => sum + p.total, 0)
  return `${method};partial=${done}/${total}`
}

export const withDuration = (method: string, ms: number) =>
  `${method};ms=${Math.max(0, Math.round(ms))}`

export const parseRetrieval = (value: string) => {
  const [method = '', ...rest] = value.split(';')
  const ms = rest.map((part) => /^ms=(\d+)$/.exec(part)?.[1]).find(Boolean)

  const model = rest.find((part) => part.startsWith('model='))?.slice(6)

  const partial = /^partial=(\d+)\/(\d+)$/.exec(rest.find((part) => part.startsWith('partial=')) ?? '')

  return {
    // set when only some of a large file was prepared for search: not a search of all of it
    ...(partial && { partial: { done: Number(partial[1]), total: Number(partial[2]) } }),
    // answers saved before there was a choice name no model
    ...((isModelChoice(model) || model === 'backup') && { model: model as AnsweringModel }),
    ...(rest.includes('fallback') && { fellBack: true }),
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
