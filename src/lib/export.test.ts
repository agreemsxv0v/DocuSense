import { describe, expect, it } from 'vitest'
import { fileNameFor, splitExports } from './export'

describe('splitExports', () => {
  it('leaves an ordinary answer alone', () => {
    expect(splitExports('Just an answer.')).toEqual({ text: 'Just an answer.', files: [] })
  })

  it('takes a PDF block out of the text', () => {
    const { text, files } = splitExports('Here it is.\n[[PDF: Travel summary]]\n# Title\n- one\n[[/PDF]]\nDone.')
    expect(text).toBe('Here it is.\n\nDone.')
    expect(files).toEqual([
      { kind: 'pdf', title: 'Travel summary', body: '# Title\n- one', isComplete: true },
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
