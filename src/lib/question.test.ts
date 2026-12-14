import { describe, expect, it } from 'vitest'
import { hasLikelyTypo, needsCalculation, searchWords, typoNote } from './question'

describe('hasLikelyTypo', () => {
  const report = 'Iron studies: test not taken. Vitamin B12 is low. Cholesterol total 149. The laptop budget for new hires. Then see the notes.'

  it.each([
    'How is my cholestrol?',
    'What is the labtop budget?',
    'How is my vitmain level?',
  ])('is true for %s', (question) => expect(hasLikelyTypo(question, report)).toBe(true))

  it('tells the model which word was probably meant', () => {
    // "icon" is a word, so the model is asked to judge; "cholestrol" is not one
    expect(typoNote('what is icon condition in my report', report)).toContain('"icon" is a real word')
    expect(typoNote('what is icon condition in my report', report)).toContain('"iron"')
    expect(typoNote('How is my cholestrol?', report)).toContain('typing mistake for "cholesterol"')
    expect(typoNote('what is iron condition in my report', report)).toBe('')
  })

  it.each([
    'What is my iron condition?',
    'What is the laptop budget for a new hire?',
    'When was the test taken?',
    'Who is the chief executive officer?',
    'Who started leading the company?',
  ])('is false for %s', (question) => expect(hasLikelyTypo(question, `${report} The loading bay. Stored goods.`)).toBe(false))
})

describe('needsCalculation', () => {
  it.each([
    'What is the total number of units sold?',
    'Which region had the highest total revenue (units times unit price)?',
    'What is the average salary in Sales?',
    'How many orders came from the East region?',
    'What percentage of orders were Pallet-Std?',
    'Who sold the most units?',
  ])('is true for %s', (question) => expect(needsCalculation(question)).toBe(true))

  it.each([
    'What is the laptop budget for new hires?',
    'Where is the fire assembly point?',
    'What is the support email address?',
    'When is the next meeting?',
    'Who is the chief executive officer?',
  ])('is false for %s', (question) => expect(needsCalculation(question)).toBe(false))
})

describe('words that are not mistakes', () => {
  const text =
    'On site roads the limit applies. The lead hand checks the rank. A manager measured it. They hired staff. ' +
    'Model HX-100 and the Porto office. ModelMax loadBelt speed. The OSI model.'

  it.each([
    ['What is the fuel tank size of the truck?', 'real words are kept, and everything is not read for them'],
    ['Who manages the depot?', 'another form of a word'],
    ['Which machine measures the noise?', 'another form of a word'],
    ['What is the budget for a new hire?', 'another form of a word'],
    ['What is the maximum load?', 'a word run into the next in a table'],
    ['What does HX-200 need?', 'a code'],
    ['What happened to the Porte office?', 'a name'],
    ['What is OSL?', 'an abbreviation'],
  ])('%s (%s)', (question) => expect(hasLikelyTypo(question, text)).toBe(false))

  it('forms of a word bring no note at all', () => {
    for (const question of ['Who manages the depot?', 'Which machine measures it?', 'What is the maximum load?']) {
      expect(typoNote(question, text)).toBe('')
    }
  })

  it('searches for the document word too, without changing the question', () => {
    const question = 'What is the fuel tank size?'
    expect(searchWords(question, text).startsWith(question)).toBe(true)
    expect(searchWords(question, text)).toContain('site')
    expect(typoNote(question, text)).toContain('do not answer about "site" instead')
  })

  it('asks which was meant when a mistake could be two words', () => {
    expect(typoNote('what is the rankk', 'the rank and the rink and the ranks')).toContain('ask which they meant')
  })
})

describe('asking for a file', () => {
  it('does not take "word" for a misspelled "work"', async () => {
    const { findLikelyTypos } = await import('./question')
    expect(findLikelyTypos('can you give me summary in word format', 'How networks work. A form of data.')).toEqual([])
  })
})
