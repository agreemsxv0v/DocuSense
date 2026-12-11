// Counts what is sent to Gemini, as Google does not say how much of the free
// limit is left.

import { MODELS } from './models'

// Google's day starts at midnight in California
const PACIFIC = 'America/Los_Angeles'
// what the free plan allows the fast model a day, until Gemini says otherwise
const FAST_LIMIT = 500

export const usageDay = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: PACIFIC })

/** When the day's count starts again. */
export const nextReset = (now = new Date()) => {
  const [hours, minutes, seconds] = now
    .toLocaleTimeString('en-GB', { timeZone: PACIFIC, hourCycle: 'h23' })
    .split(':')
    .map(Number) as [number, number, number]
  const left = 24 * 3600 - (hours * 3600 + minutes * 60 + seconds)
  return new Date(now.getTime() - now.getMilliseconds() + left * 1000)
}

/**
 * Notes one request that Gemini accepted, or, with `dailyLimit`, that it refused
 * because the day's limit is used up. Never gets in the way of an answer.
 */
export const recordUsage = async (model: string, refused?: { dailyLimit: number | null }) => {
  // tests only pretend to call Gemini
  if (process.env.NODE_ENV === 'test') return
  try {
    const { db } = await import('@/db')
    const key = { day: usageDay(), model }
    const change = refused
      ? { isUsedUp: true, ...(refused.dailyLimit && { limit: refused.dailyLimit }) }
      : { isUsedUp: false }
    await db.geminiUsage.upsert({
      where: { day_model: key },
      create: { ...key, ...change, count: refused ? 0 : 1 },
      update: { ...change, ...(!refused && { count: { increment: 1 } }) },
    })
  } catch (error) {
    console.error('Could not count the request', error)
  }
}

type Row = { model: string; count: number; limit: number | null; isUsedUp: boolean }

/** One line for each model the user can pick, and the rest added together. */
export const summarize = (rows: Row[]) => {
  const fastId = process.env.GEMINI_CHAT_MODEL || MODELS.fast.id
  const line = (id: string, label: string, name: string, usualLimit: number | null) => {
    const row = rows.find((r) => r.model === id)
    return {
      label,
      name,
      count: row?.count ?? 0,
      limit: row?.limit ?? usualLimit,
      isUsedUp: row?.isUsedUp ?? false,
    }
  }
  return {
    models: [
      line(fastId, MODELS.fast.label, MODELS.fast.name, FAST_LIMIT),
      line(MODELS.smart.id, MODELS.smart.label, MODELS.smart.name, null),
    ],
    // reading scanned files, suggested questions, comparing with a job
    other: rows
      .filter((r) => r.model !== fastId && r.model !== MODELS.smart.id)
      .reduce((sum, r) => sum + r.count, 0),
  }
}

export const todaysUsage = async () => {
  const { db } = await import('@/db')
  const rows = await db.geminiUsage.findMany({ where: { day: usageDay() } })
  return { ...summarize(rows), resetsAt: nextReset().toISOString() }
}
