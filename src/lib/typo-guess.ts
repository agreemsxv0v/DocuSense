// An answer may begin "Assuming you meant X" when a word of the question looked mistyped.
// That is only right when X is a word of the documents the user did not type: the model once
// began "Assuming you meant iron" about shoes, copying the example in its instructions.

const SOURCE = /^\s*(?:\[\[SOURCE:[^\]]*\]\]\s*)?/i
const GUESS = /^assuming you meant\s+["“'‘]?([^.,\n"”'’]+?)["”'’]?\s*[,.]\s*/i
const PHRASE = 'assuming you meant'
// a guess longer than this is no guess at a word
const LONGEST_HEAD = 160

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const mentions = (text: string, words: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(words)}($|[^\\p{L}\\p{N}])`, 'iu').test(text)

/** The answer without a guess at a typo that names a word the documents do not have, or one the user typed. */
export const dropFalseTypoGuess = (answer: string, question: string, documentText: string) => {
  const source = answer.match(SOURCE)![0]
  const rest = answer.slice(source.length)
  const guess = rest.match(GUESS)
  if (!guess) return answer
  const meant = guess[1]!.trim()
  if (mentions(documentText, meant) && !mentions(question, meant)) return answer
  const after = rest.slice(guess[0].length)
  return source + after.charAt(0).toUpperCase() + after.slice(1)
}

/** True once enough of the answer has come to tell whether it begins with a guess at a typo. */
export const canTellGuess = (head: string) => {
  // the source line first, which may still be arriving
  if (/^\s*\[\[/.test(head) && !/\]\]/.test(head)) return head.length > LONGEST_HEAD
  const rest = head.slice(head.match(SOURCE)![0].length).toLowerCase()
  if (rest.length < PHRASE.length) return !PHRASE.startsWith(rest)
  if (!rest.startsWith(PHRASE)) return true
  return GUESS.test(rest) || rest.length > LONGEST_HEAD
}

/**
 * The answer as it streams, with the beginning held back for a moment so that a wrong guess at a
 * typo is never shown. Only the start is touched; the rest passes straight through.
 */
export const withoutFalseTypoGuess = (stream: ReadableStream<Uint8Array>, question: string, documentText: string) => {
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let head = ''
  let isPast = false
  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        if (isPast) return controller.enqueue(chunk)
        head += decoder.decode(chunk, { stream: true })
        if (!canTellGuess(head)) return
        isPast = true
        controller.enqueue(encoder.encode(dropFalseTypoGuess(head, question, documentText)))
      },
      flush(controller) {
        if (isPast) return
        head += decoder.decode()
        if (head) controller.enqueue(encoder.encode(dropFalseTypoGuess(head, question, documentText)))
      },
    })
  )
}
