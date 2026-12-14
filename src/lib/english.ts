// Whether a word is an ordinary English one. A question's "size" is what the user
// meant to type, even when the document only says "site"; "labtop" is not.
// The list is large, so this is for the server only.

import words from 'an-array-of-english-words'

let known: Set<string> | undefined

export const isEnglishWord = (word: string) => {
  known ??= new Set(words)
  return known.has(word.toLowerCase())
}
