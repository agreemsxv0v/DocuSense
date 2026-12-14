import { describe, expect, it } from 'vitest'
import { hasLikelyTypo, needsCalculation, typoNote } from './question'

describe('hasLikelyTypo', () => {
  const report = 'Iron studies: test not taken. Vitamin B12 is low. Cholesterol total 149. The laptop budget for new hires. Then see the notes.'

  it.each([
    'what is the icon condition in my report',
    'How is my cholestrol?',
    'What is the labtop budget?',
    'How is my vitmain level?',
  ])('is true for %s', (question) => expect(hasLikelyTypo(question, report)).toBe(true))

  it('tells the model which word was probably meant', () => {
    expect(typoNote('what is icon condition in my report', report)).toContain('typing mistake for "iron"')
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

describe('asking for a file', () => {
  it('does not take "word" for a misspelled "work"', async () => {
    const { findLikelyTypos } = await import('./question')
    expect(findLikelyTypos('can you give me summary in word format', 'How networks work. A form of data.')).toEqual([])
  })
})
