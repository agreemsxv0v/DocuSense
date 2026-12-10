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

// a pause this long means the question is finished
export const PAUSE_MS = 2_000
// and this long without a first word means nothing is coming
export const NO_SPEECH_MS = 8_000
// how long the browser gets to wrap up after being told to stop
export const CLOSE_MS = 1_000

/**
 * Listens for one question. Some browsers, iPhone Safari among them, keep the
 * microphone open long after the speaking has ended, so it is stopped here after
 * a pause, and given up on if the browser does not answer that either.
 */
export const listen = (
  recognition: Recognition,
  {
    onText,
    onError,
    onEnd,
  }: { onText: (text: string) => void; onError: (error: string) => void; onEnd: () => void }
) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  let heard = ''
  let isOver = false

  const end = () => {
    if (isOver) return
    isOver = true
    clearTimeout(timer)
    onEnd()
  }

  /** Ends at once and ignores anything still on its way. */
  const cancel = () => {
    recognition.onresult = recognition.onerror = recognition.onend = null
    recognition.abort()
    end()
  }

  /** Finishes the sentence being heard. */
  const stop = () => {
    if (isOver) return
    clearTimeout(timer)
    timer = setTimeout(cancel, CLOSE_MS)
    recognition.stop()
  }

  const stopAfter = (ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(stop, ms)
  }

  recognition.onresult = (event) => {
    const text = transcriptOf(event.results)
    // the same words sent again are not more speaking
    if (isOver || text === heard) return
    heard = text
    onText(text)
    stopAfter(PAUSE_MS)
  }
  recognition.onerror = (event) => onError(event.error)
  recognition.onend = end

  recognition.start()
  stopAfter(NO_SPEECH_MS)

  return { stop, cancel }
}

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
