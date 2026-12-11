// When Gemini fails halfway through an answer it is asked again, and this mark in
// the stream says: forget what came before, here is the answer from the start.
export const RESTART = '\u001e'

/** The text of the latest try. */
export const latestAttempt = (text: string) => text.slice(text.lastIndexOf(RESTART) + 1)
