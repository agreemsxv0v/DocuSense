// Every piece of a Word file says which heading it is under, and that heading's
// parents, whether the headings have Word's styles or are typed as numbers.

import { describe, expect, it } from 'vitest'
import { loadDocuments } from './indexing'
import { makeDocx } from './make-docx'
import { splitByStructure } from './structure'

const long = (word: string) =>
  Array.from({ length: 20 }, (_, i) => `The ${word} is looked over on round ${i} by whoever is on duty that day.`).join(' ')

// long paragraphs under every heading, so each part becomes pieces of its own
const roles = (role: (n: number, name: string) => string, sub: (n: number, m: number, name: string) => string) =>
  ['Forklift driver', 'Shift planner']
    .map((name, i) =>
      [
        role(i + 1, name),
        long('cab'),
        sub(i + 1, 1, 'Training'),
        `New people complete ${12 + i} hours of training. ${long('course')}`,
        sub(i + 1, 2, 'Renewal'),
        `The certificate is renewed every ${14 + i} months. ${long('card')}`,
      ].join('\n\n')
    )
    .join('\n\n')

const pieces = async (markdown: string) => {
  const blob = await makeDocx({ title: 'Role guide', markdown })
  return splitByStructure(await loadDocuments(blob, 'roles.docx'))
}
const under = (chunks: string[], fact: string) => chunks.find((chunk) => chunk.includes(fact))!.split('\n')[0]

describe('headings of a Word file', () => {
  it('keeps the parent of a heading with Word styles', async () => {
    const chunks = await pieces(roles((_n, name) => `# ${name}`, (_n, _m, name) => `## ${name}`))
    expect(under(chunks, '13 hours')).toBe('Section: Shift planner > Training')
    expect(under(chunks, 'every 14 months')).toBe('Section: Forklift driver > Renewal')
  })

  it('keeps the parent of a numbered heading typed as ordinary text', async () => {
    // "1 Forklift driver" rather than "1." which the file maker would turn into a list
    const chunks = await pieces(roles((n, name) => `${n} ${name}`, (n, m, name) => `${n}.${m} ${name}`))
    expect(under(chunks, '13 hours')).toBe('Section: 2 Shift planner > 2.1 Training')
    expect(under(chunks, 'every 14 months')).toBe('Section: 1 Forklift driver > 1.2 Renewal')
  })
})

describe('a parent numbered by Word itself', () => {
  it('is still the parent, though its number is not in the text', async () => {
    // "1." and "2." become Word's automatic numbering
    const chunks = await pieces(roles((n, name) => `${n}. ${name}`, (n, m, name) => `${n}.${m} ${name}`))
    expect(under(chunks, '13 hours')).toBe('Section: Shift planner > 2.1 Training')
    expect(under(chunks, 'every 14 months')).toBe('Section: Forklift driver > 1.2 Renewal')
  })
})

describe('a small title inside a numbered part', () => {
  it('does not take the place of the parts above it', async () => {
    const text = ['3. Night shift', long('gate'), '3.1 Handover', long('log'), 'Spare keys', `Kept in a box. ${long('box')}`].join('\n\n')
    const chunks = splitByStructure(await loadDocuments(new Blob([text]), 'a.txt'))
    expect(under(chunks, 'Kept in a box')).toContain('Section: 3. Night shift >')
  })
})

describe('a part too short to stand alone', () => {
  it('stays with its own parent, never another', async () => {
    const blob = await makeDocx({
      title: 'Guide',
      markdown: ['# Night shift', '## Keys', 'Keys are passed on.', '# Day shift', '## Gate', 'The gate is opened.'].join('\n\n'),
    })
    const chunks = splitByStructure(await loadDocuments(blob, 'a.docx'))
    for (const chunk of chunks.filter((c) => c.includes('Keys are passed on'))) {
      expect(chunk.split('\n')[0]).toContain('Night shift')
    }
  })
})

describe('numbered headings in a text file', () => {
  const split = async (text: string) => splitByStructure(await loadDocuments(new Blob([text]), 'a.txt'))

  it('keeps "3." above "3.1"', async () => {
    const chunks = await split(['3. Night shift', long('gate'), '3.1 Handover', `Keys are passed on. ${long('log')}`].join('\n\n'))
    expect(under(chunks, 'Keys are passed on')).toBe('Section: 3. Night shift > 3.1 Handover')
  })

  it('does not take a numbered step for a heading', async () => {
    const chunks = await split([`2.1 Handover`, long('gate'), '1. Open the valve', long('pipe')].join('\n\n'))
    expect(chunks.every((chunk) => !chunk.split('\n')[0]!.includes('Open the valve'))).toBe(true)
  })
})
