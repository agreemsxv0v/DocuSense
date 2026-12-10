// Turning speech into text with what the browser already has. Chrome, Edge and
// Safari have it, Firefox does not.

type Result = ArrayLike<{ transcript: string }>

export type Recognition = {
  lang: string
  interimResults: boolean
  onresult: ((event: { results: ArrayLike<Result> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

/** The browser's recogniser, or null where there is none. */
export const getRecognition = (): (new () => Recognition) | null => {
  if (typeof window === 'undefined') return null
  const scope = window as unknown as Record<string, (new () => Recognition) | undefined>
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

/** Everything heard so far. */
export const transcriptOf = (results: ArrayLike<Result>) =>
  Array.from(results, (result) => result[0]?.transcript ?? '')
    .join('')
    .trim()

/** What was typed before speaking, followed by what was said. */
export const addSpoken = (typed: string, spoken: string) =>
  [typed.trimEnd(), spoken].filter(Boolean).join(' ')

/** Why it did not work, in words for the user. Null when there is nothing to say. */
export const speechProblem = (error: string) => {
  // stopped on purpose
  if (error === 'aborted') return null
  if (error === 'not-allowed' || error === 'service-not-allowed') {
    return 'Allow the microphone for this site in your browser settings, then try again.'
  }
  if (error === 'no-speech') return 'Nothing was heard. Tap the microphone and speak.'
  // some browsers, such as Brave, have the button but not the service behind it
  if (error === 'network') return 'This browser could not turn speech into text. Try Chrome or Safari.'
  return 'Voice input did not work. Please type your question.'
}
