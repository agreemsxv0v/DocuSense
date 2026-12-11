import { describe, expect, it } from 'vitest'
import { fileNameFor, splitExports, formatSize } from './export'

describe('splitExports', () => {
  it('leaves an ordinary answer alone', () => {
    expect(splitExports('Just an answer.')).toEqual({ text: 'Just an answer.', files: [] })
  })

  it('takes a PDF block out of the text', () => {
    const { text, files } = splitExports('Here it is.\n[[PDF: Travel summary]]\n# Title\n- one\n[[/PDF]]\nDone.')
    expect(text).toBe('Here it is.\n\nDone.')
    expect(files).toEqual([
      { kind: 'pdf', title: 'Travel summary', body: '# Title\n- one', isComplete: true, unverified: [] },
    ])
  })

  it('reads a CSV block, and several blocks', () => {
    const { files } = splitExports('[[CSV: Orders]]\na,b\n1,2\n[[/CSV]]\n[[PDF: X]]hi[[/PDF]]')
    expect(files.map((file) => [file.kind, file.title])).toEqual([['csv', 'Orders'], ['pdf', 'X']])
    expect(files[0]!.body).toBe('a,b\n1,2')
  })

  it('marks a block that is still arriving as incomplete', () => {
    const { text, files } = splitExports('Sure.\n[[PDF: Summary]]\n# Sum')
    expect(text).toBe('Sure.')
    expect(files[0]).toMatchObject({ isComplete: false, body: '# Sum' })
  })

  it('hides a marker that is only partly written', () => {
    for (const partial of ['[', '[[', '[[P', '[[PDF', '[[PDF: Sum', '[[csv:']) {
      expect(splitExports(`Sure. ${partial}`).text).toBe('Sure.')
    }
  })

  it('does not hide ordinary brackets', () => {
    expect(splitExports('See [1] and [[note]]').text).toBe('See [1] and [[note]]')
  })

  it('gives a title when none is written', () => {
    expect(splitExports('[[PDF:]]x[[/PDF]]').files[0]!.title).toBe('DocuSense answer')
  })
})

describe('fileNameFor', () => {
  it('makes a safe name', () => {
    expect(fileNameFor('Q3 report: Revenue / costs?')).toBe('Q3-report-Revenue-costs')
    expect(fileNameFor('???')).toBe('docusense')
  })
})

import { summarizeExports } from './export'

describe('summarizeExports', () => {
  it('keeps the text and notes that a file was made, without its content', () => {
    const out = summarizeExports('Here you go.\n[[PDF: Report]]\nsecret body\n[[/PDF]]')
    expect(out).toContain('Here you go.')
    expect(out).toContain('PDF file "Report"')
    expect(out).not.toContain('secret body')
  })
})

import { findUnverified, verifyExports } from './export'

const resume = 'AGREEM SAINI\nCGI March 2025 – Present\nAssociate System Engineer\nCorrected overstatements of 8.5% to 101%. Reports have 16 worksheets. Total 3,482.50. Contact me@x.example'

describe('findUnverified', () => {
  it('flags a changed name', () => {
    expect(findUnverified('Worked at CGM as an engineer.', resume)).toEqual(['CGM'])
  })
  it('accepts what the document says, however it is written', () => {
    expect(findUnverified('Worked at CGI. Fixed costs by 8.5% to 101%. Total 3482.50, 16 worksheets.', resume)).toEqual([])
  })
  it('flags a number that is not there', () => {
    expect(findUnverified('It has 17 worksheets and costs 3,482.60', resume)).toEqual(['17', '3482.60'])
  })
  it('flags an address that is not there', () => {
    expect(findUnverified('Mail you@x.example or me@x.example', resume)).toEqual(['you@x.example'])
  })
  it('ignores capitals that only start a line, cell or sentence', () => {
    const text = '# Overview\n- Profession: engineer\n| Summary | Result |\nHello there. Fine.'
    expect(findUnverified(text, resume)).toEqual([])
  })
  it('does not flag an ordinary heading word such as Expertise', () => {
    expect(findUnverified('Technical Skills and Expertise', resume)).toEqual([])
  })
  it('does not flag the wording of report headings', () => {
    expect(findUnverified('### Vital Parameters & Findings\n### Vitals & Physical Measurements\n### Suggested Future Tests', resume)).toEqual([])
  })
  it('flags a capitalized word in the middle of a sentence', () => {
    expect(findUnverified('He moved to Berlin for work', resume)).toEqual(['Berlin'])
  })
  it('does not flag small numbers or list numbers', () => {
    expect(findUnverified('1. First\n2. Second step has 3 parts', resume)).toEqual([])
  })
  it('accepts a word that is in the question', () => {
    expect(findUnverified('About Berlin', resume, 'summarize it for Berlin')).toEqual([])
  })
})

describe('verifyExports', () => {
  it('writes the missing terms into the closing marker, and splitExports reads them', () => {
    const saved = verifyExports('Here.\n[[PDF: Resume]]\nWorked at CGM for 16 worksheets.\n[[/PDF]]', resume)
    expect(saved).toContain('[[/PDF|CGM]]')
    expect(splitExports(saved).files[0]!.unverified).toEqual(['CGM'])
    expect(splitExports(saved).text).toBe('Here.')
  })
  it('leaves a clean file and a plain answer as they are', () => {
    const clean = '[[CSV: Pay]]\na,b\n[[/CSV]]'
    expect(verifyExports(clean, resume)).toBe(clean)
    expect(verifyExports('No files here.', resume)).toBe('No files here.')
  })
})

describe('findUnverified on a real summary', () => {
  const doc = `AGREEM SAINI
Software Engineer (Python, REST APIs) | B.E. - Computer Science and Engineering
Professional Summary
Software Engineer and CS graduate with 1+ years of experience writing production Python and React code, building REST APIs and microservices with FastAPI and Flask, and delivering automation tools in an Agile team. Built data-driven services across AWS, Azure, GCP, and OCI.
CGI March 2025 – Present
Associate System Engineer
FinOps Platform Python, FastAPI, REST APIs, Elasticsearch, Kubernetes
Debugged cloud pricing and Elasticsearch data-retrieval issues, correcting cost overstatements of 8.5% to 101%.
Built and deployed a FastAPI reporting service on Kubernetes that generates monthly cloud cost reports (16 worksheets).
Self-Service Analytics Platform React, Ant Design, Python, Flask, PostgreSQL, Playwright, Superset
Built a proof-of-concept AI analytics bot in Apache Superset.
Rajiv Gandhi Institute of Technology, Bengaluru 2020 – 2024
Bachelor of Engineering – Computer Science and Engineering CGPA: 8.15/10
BOOK_BANTER 2023 – 2024
Python, Flask, REST APIs, LLMs, RAG, Hugging Face, AWS S3
GPT-3.5 Turbo and Hugging Face models`

  const summary = `# Summary of Agreem Saini's Resume
## Overview
- Name: Agreem Saini
- Education: B.E. in Computer Science and Engineering from Rajiv Gandhi Institute of Technology, Bengaluru (2020 – 2024, CGPA: 8.15/10)
## Key Experience & Projects
- CGM (Associate System Engineer, March 2025 – Present):
  - Built a cross-cloud price comparison engine for AWS, Azure, GCP, and OCI.
  - Developed Flask REST APIs, React frontend components, and a proof-of-concept AI analytics bot in Apache Superset.
- BOOK_BANTER Project (2023 – 2024):
  - Built an AI document intelligence application using Python, Flask, GPT-3.5 Turbo, Hugging Face, and a RAG pipeline.`

  it('finds only the wrong company name', () => {
    expect(findUnverified(summary, doc)).toEqual(['CGM'])
  })
})

describe('findUnverified with text that runs words together', () => {
  const glued = 'Work Experience\nCGIMarch 2025 – Present\nAssociate System EngineeringCGPA: 8.15/10\nBOOK_BANTER2023 – 2024\nPython, Flask'
  it('finds a name that is there, even when it is stuck to the next word', () => {
    expect(findUnverified('CGI (March 2025 – Present). BOOK_BANTER (2023 – 2024). CGPA: 8.15/10', glued)).toEqual([])
  })
  it('still catches a wrong name', () => {
    expect(findUnverified('CGM (March 2025 – Present).', glued)).toEqual(['CGM'])
  })
  it('does not accept an acronym that is only part of a longer one', () => {
    expect(findUnverified('Uses GI daily.', 'The RAIL logic')).toEqual(['GI'])
  })
})

describe('a file the model did not close', () => {
  it('is closed when the answer is saved', () => {
    const saved = verifyExports('Here.\n[[PDF: Report]]\n# Title\nWorked at CGM.', 'Worked at CGI.')
    const { files } = splitExports(saved)
    expect(files[0]).toMatchObject({ isComplete: true, unverified: ['CGM'] })
  })
})

describe('file size', () => {
  it('is written in the unit that fits', () => {
    expect(formatSize(900)).toBe('900 B')
    expect(formatSize(90_000)).toBe('88 KB')
    expect(formatSize(1_500_000)).toBe('1.4 MB')
  })
})

describe('plurals in a file', () => {
  it('are found when the document has the singular, and the other way round', () => {
    const source = 'the topology of a network, its classes, a switch and many devices'
    expect(findUnverified('Topologies, Class, Switches and Device', source)).toEqual([])
  })
})
