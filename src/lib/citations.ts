// The model sometimes invents tags such as [[:cite page 1]], [[:page: 1]] or [[: 3]].
// They mean nothing to the reader. Only a "cite" or "page" with a number, or a colon
// and a number: [[:digit:]] in code must stay.
const TAG = String.raw`\[\[\s*(?::?\s*(?:cite|page)s?\b[^\[\]\n]*\d[^\[\]\n]*|:\s*\d[\d\s,:-]*)\]\]`

// sometimes one is only begun: "[[:" alone on a line
const BEGUN = /^[ \t]*\[\[:[ \t]*(?:\r?\n|$)/gm

// a line holding nothing else goes altogether
const OWN_LINES = new RegExp(String.raw`^(?:[ \t]*${TAG})+[ \t]*(?:\r?\n|$)`, 'gim')
const IN_TEXT = new RegExp(String.raw`[ \t]*${TAG}`, 'gi')

export const removeCitations = (answer: string) =>
  answer.replace(OWN_LINES, '').replace(IN_TEXT, '').replace(BEGUN, '')
