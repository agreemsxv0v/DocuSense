import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { splitExports, verifyExports } from './export'
import { makeDocx } from './make-docx'

const contents = async (markdown: string) => {
  const blob = await makeDocx({ title: 'Notes', markdown, source: 'file.pdf' })
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  return zip.file('word/document.xml')!.async('string')
}

describe('makeDocx', () => {
  it('writes headings, bold text, lists and tables into the file', async () => {
    const xml = await contents(
      '# Topologies\nA **star** network.\n- Ring\n1. Bus\n\n| Layer | Name |\n|---|---|\n| 1 | Physical |\n\n---'
    )
    for (const text of ['Notes', 'file.pdf', 'Topologies', 'star', 'Ring', 'Bus', 'Physical']) {
      expect(xml).toContain(text)
    }
    expect(xml).toContain('<w:tbl>')
    expect(xml).not.toContain('**')
  })

  it('keeps other languages as they are', async () => {
    expect(await contents('नमस्ते → ₹500')).toContain('नमस्ते → ₹500')
  })

  it('makes a file from nothing', async () => {
    expect(await contents('')).toContain('Notes')
  })
})

describe('Word markers in an answer', () => {
  it('become a file, and are hidden while still arriving', () => {
    const { text, files } = splitExports('Here it is.\n[[WORD: Notes]]\n# Title\n[[/WORD]]')
    expect(text).toBe('Here it is.')
    expect(files[0]).toMatchObject({ kind: 'word', title: 'Notes', body: '# Title', isComplete: true })
    for (const partial of ['[[W', '[[WORD', '[[WORD: No']) {
      expect(splitExports(`Sure. ${partial}`).text).toBe('Sure.')
    }
  })

  it('are checked against the document, and closed if the model forgot', () => {
    const saved = verifyExports('[[WORD: Notes]]\nWorked at CGM.', 'Worked at CGI.')
    expect(splitExports(saved).files[0]!.unverified).toEqual(['CGM'])
  })
})
