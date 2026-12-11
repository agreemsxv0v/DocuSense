import { describe, expect, it } from 'vitest'
import { removeCitations } from './citations'

describe('removeCitations', () => {
  it('removes the tags the model made up, with their lines', () => {
    expect(removeCitations('[[SOURCE: document]]\n\n[[:cite page 1]]\n[[:cite page 3]]\n\nThis is a job description.')).toBe(
      '[[SOURCE: document]]\n\n\nThis is a job description.'
    )
    expect(removeCitations('[[SOURCE: document]]\n\n[[: 3]]\nThis is it.')).toBe('[[SOURCE: document]]\n\nThis is it.')
  })

  it('removes one that was only begun', () => {
    expect(removeCitations('[[SOURCE: document]]\n\n[[:\nThis is it.')).toBe('[[SOURCE: document]]\n\nThis is it.')
  })

  it('removes them from inside a sentence', () => {
    expect(removeCitations('The pay is 9-16 LPA [[cite: 1, 3]].')).toBe('The pay is 9-16 LPA.')
    expect(removeCitations('In Pune [[page 2]] [[:page 3]].')).toBe('In Pune.')
    expect(removeCitations('In Pune [[:page: 1]] [[page: 2]].')).toBe('In Pune.')
  })

  it('leaves the app’s own marks and code alone', () => {
    const text = '[[SOURCE: general | regex]]\n[[QUOTE: "page 1"]]\n[[QUOTE|ok|page 1|text]]\n[[PDF: Page 2]]\n[[/PDF]]\ngrep "[[:digit:]]" and [[1, 2], [3]]'
    expect(removeCitations(text)).toBe(text)
  })
})
