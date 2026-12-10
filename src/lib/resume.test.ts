import { describe, expect, it } from 'vitest'
import { looksLikeResume } from './resume'

const resume = `ASHA RAO
asha@example.com | 98765 43210
Professional Summary
Software engineer.
Work Experience
Acme, 2024 - Present
Education
B.E. Computer Science
Technical Skills
Python, SQL`

const report = `Max Lab. Patient Name: Asha Rao. Email: care@lab.example
Vitamin B12 164 pg/ml Concern
Iron studies Test not taken`

describe('looksLikeResume', () => {
  it('knows a resume by its sections, whatever the file is called', () => {
    expect(looksLikeResume(resume, 'scan_0042.pdf')).toBe(true)
  })

  it('knows a fresher resume with projects and no job yet', () => {
    expect(looksLikeResume(resume.replace('Work Experience', 'Projects'), 'a.pdf')).toBe(true)
  })

  it.each(['Agreem_Resume.pdf', 'my cv.docx', 'CV-2026.pdf', 'curriculum_vitae.pdf'])('trusts the name %s', (name) => {
    expect(looksLikeResume('', name)).toBe(true)
  })

  it('says no to other documents', () => {
    expect(looksLikeResume(report, 'report.pdf')).toBe(false)
    expect(looksLikeResume('A policy about leave. Email hr@example.com.', 'policy.txt')).toBe(false)
    // "cv" inside a word is not a name for a resume
    expect(looksLikeResume(report, 'cvs-pharmacy-bill.pdf')).toBe(false)
  })

  it('says no to a long document that happens to mention everything', () => {
    expect(looksLikeResume(resume + ' lorem'.repeat(6000), 'handbook.pdf')).toBe(false)
  })
})
