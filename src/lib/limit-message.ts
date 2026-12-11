// Gemini's free plan has a limit per minute and one per day. Telling someone to
// wait a minute when the day's is used up only has them trying again and again.

const INDIA = 'Asia/Kolkata'

const dayIn = (time: number) => new Date(time).toLocaleDateString('en-GB', { timeZone: INDIA })

/** What to tell the user, from the body of Gemini's "too many requests" error. */
export const limitMessage = (details: string, now = Date.now()) => {
  // the id of the limit, such as GenerateRequestsPerDayPerProjectPerModel-FreeTier
  if (!/PerDay/i.test(details)) return 'The free Gemini limit was reached. Wait a minute and try again.'

  const used = 'Today’s free Gemini limit is used up.'
  // how long until it is available again: "retryDelay": "4473s"
  const seconds = Number(details.match(/"retryDelay":\s*"(\d+)/)?.[1] ?? 0)
  if (!seconds) return `${used} Try again tomorrow.`

  // up to the next whole minute, so that the time given is never too early
  const at = Math.ceil((now + seconds * 1000) / 60_000) * 60_000
  const time = new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: INDIA })
  const tomorrow = dayIn(at) === dayIn(now) ? '' : ' tomorrow'
  return `${used} Try again after ${time}${tomorrow} (India time).`
}
