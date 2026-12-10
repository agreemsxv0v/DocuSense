import { describe, expect, it, vi } from 'vitest'

vi.mock('./gemini', () => ({ generateText: vi.fn(), OCR_MODEL: 'small' }))

import { checkMatch, isInResume } from './job-match'

const resume = 'Work Experience\nBuilt REST APIs with FastAPI and Flask.\nCGPA: 8.15/10 Technical Skills: Python,SQL, C++'

const reply = (requirements: object[]) => JSON.stringify({ isResume: true, requirements, suggestions: ['a', 'b', 'c', 'd', 'e'] })

describe('isInResume', () => {
  it('ignores differences in spacing and punctuation', () => {
    expect(isInResume(resume, 'Python, SQL, C++')).toBe(true)
    expect(isInResume(resume, 'REST APIs ... Flask')).toBe(true)
  })
  it('does not find words that are not there', () => {
    expect(isInResume(resume, 'Built APIs with Django')).toBe(false)
    expect(isInResume(resume, '')).toBe(false)
  })
})

describe('checkMatch', () => {
  it('counts the score from the requirements', () => {
    const result = checkMatch(
      reply([
        { requirement: 'Python', status: 'met', evidence: 'Python,SQL' },
        { requirement: 'APIs', status: 'partial', evidence: 'REST APIs' },
        { requirement: 'Java', status: 'missing', evidence: '' },
        { requirement: 'Go', status: 'missing', evidence: '' },
      ]),
      resume
    )
    expect(result.score).toBe(38)
    expect(result.suggestions).toHaveLength(4)
  })

  it('does not count a skill in full when its proof is not in the resume', () => {
    const [item] = checkMatch(reply([{ requirement: 'Django', status: 'met', evidence: 'Expert in Django' }]), resume).requirements
    expect(item).toEqual({ requirement: 'Django', isGeneral: false, status: 'partial', evidence: '' })
  })

  it('lets a skill count for more than a general quality', () => {
    const result = checkMatch(
      reply([
        { requirement: 'Verilog', isGeneral: false, status: 'missing', evidence: '' },
        { requirement: 'Teamwork', isGeneral: true, status: 'met', evidence: 'REST APIs' },
      ]),
      resume
    )
    expect(result.score).toBe(20)
  })

  it('copes with an empty reply', () => {
    expect(checkMatch('{"isResume": false}', resume)).toEqual({ isResume: false, score: 0, requirements: [], suggestions: [] })
  })
})
