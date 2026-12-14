import { Document } from 'langchain/document'
import { describe, expect, it } from 'vitest'
import { makePdf } from './make-pdf'
import { readPdf } from './pdf-read'
import { CHUNK_SIZE, splitByStructure } from './structure'

const sentences = (word: string, count: number) =>
  Array.from({ length: count }, (_, i) => `The ${word} is checked on round ${i} by whoever is on duty.`).join(' ')

const read = async (markdown: string) =>
  readPdf(new Blob([Buffer.from(await makePdf({ title: 'Manual', markdown }))]))

describe('splitByStructure with a PDF', () => {
  it('tells every piece which headings it is under, on later pages too', async () => {
    const markdown = `# Pump A\n\n${sentences('pump', 90)}\n\n## Care\n\nReplace the filter every 30 days.`
    const chunks = splitByStructure(await read(markdown))
    const found = chunks.find((chunk) => chunk.includes('every 30 days'))!
    expect(found).toMatch(/^\[Page 2\]\nSection: .*Pump A > Care\n/)
    expect(chunks.every((chunk) => chunk.length <= CHUNK_SIZE + 260)).toBe(true)
  })

  it('never carries on into the next chapter', async () => {
    const markdown = `# Pump A\n\n${sentences('pump', 8)}\n\n# Fan B\n\n${sentences('fan', 8)}`
    const chunks = splitByStructure(await read(markdown))
    expect(chunks.filter((chunk) => chunk.includes('The pump') && chunk.includes('The fan'))).toEqual([])
  })

  it('keeps a table together', async () => {
    const table = ['| Code | Meaning |', '|---|---|', ...Array.from({ length: 8 }, (_, i) => `| E-${i} | fault ${i} |`)]
    const markdown = `# Pump A\n\n${sentences('pump', 33)}\n\n${table.join('\n')}`
    const holding = splitByStructure(await read(markdown)).filter((chunk) => chunk.includes('fault 0'))
    expect(holding).toHaveLength(1)
    expect(holding[0]).toContain('fault 7')
  })
})

describe('splitByStructure with plain text', () => {
  const split = (text: string) => splitByStructure([new Document({ pageContent: text })])

  it('knows headings written as titles, numbers or markdown', () => {
    const chunks = split(
      [`Sick leave`, sentences('note', 8), `2.4 Notice periods`, sentences('notice', 8), `## Pay day`, sentences('wage', 8)].join('\n\n')
    )
    expect(chunks.map((chunk) => chunk.split('\n')[0])).toEqual([
      'Section: Sick leave',
      'Section: 2.4 Notice periods',
      'Section: Pay day',
    ])
  })

  it('loses no words, even with no structure at all', () => {
    const words = Array.from({ length: 1500 }, (_, i) => `w${i}`)
    const chunks = split(words.join(' '))
    expect(chunks.length).toBeGreaterThan(3)
    for (const word of words) expect(chunks.some((chunk) => chunk.split(/\s+/).includes(word))).toBe(true)
  })

  it('makes no piece from nothing', () => {
    expect(split('   \n\n ')).toEqual([])
  })

  it('keeps a file that is only a title', () => {
    expect(split('# Only a title')).toEqual(['Section: Only a title\nOnly a title'])
  })
})
