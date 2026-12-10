import { describe, expect, it, vi } from 'vitest'
import { splitExports, verifyExports } from './export'
import { makePdf } from './make-pdf'
import { fillRows, selectRows } from './table-rows'

const sheet = {
  name: 'CSV',
  rows: [
    ['Difficulty', 'Title', 'Frequency', 'Link'],
    ['EASY', 'Two Sum', '100', 'https://x.com/two-sum'],
    ['MEDIUM', 'Pow(x, n)', '9', 'https://x.com/pow'],
    ['EASY', 'Say "hi" | wave', '75.5', 'https://x.com/hi'],
  ],
}
const files = [{ name: 'list.csv', sheets: [sheet] }]
const block = (kind: string, spec: object) =>
  `Here it is.\n[[${kind}: Problems]]\n[[ROWS: ${JSON.stringify(spec)}]]\n[[/${kind}]]`

describe('choosing rows', () => {
  it('takes every row and column when nothing narrows it', () => {
    expect(selectRows(files, {}).rows).toHaveLength(3)
    expect(selectRows(files, {}).header).toEqual(sheet.rows[0])
  })

  it('filters, whatever the capitals', () => {
    const { rows } = selectRows(files, { columns: ['title'], where: [{ column: 'difficulty', value: 'easy' }] })
    expect(rows).toEqual([['Two Sum'], ['Say "hi" | wave']])
  })

  it('compares and sorts numbers as numbers', () => {
    const { rows } = selectRows(files, {
      columns: ['Frequency'],
      where: [{ column: 'Frequency', op: '>', value: 8 }],
      sortBy: 'Frequency',
      descending: true,
      limit: 2,
    })
    expect(rows).toEqual([['100'], ['75.5']])
  })

  it('refuses a column the file does not have', () => {
    expect(() => selectRows(files, { columns: ['Salary'] })).toThrow('Salary')
  })
})

describe('putting the rows into a file', () => {
  it('writes a CSV with commas and quotes kept safe', () => {
    const answer = fillRows(block('CSV', { columns: ['Title'] }), files)
    expect(splitExports(answer).files[0]).toMatchObject({
      isComplete: true,
      body: 'Title\nTwo Sum\n"Pow(x, n)"\n"Say ""hi"" | wave"',
    })
    expect(answer).toContain('3 rows were copied')
  })

  it('writes a table for a PDF', () => {
    const answer = fillRows(block('PDF', { columns: ['Title', 'Link'] }), files)
    expect(splitExports(answer).files[0]!.body).toContain('| Say "hi" / wave | https://x.com/hi |')
  })

  it('keeps every row of a long spreadsheet, and makes a PDF of it', async () => {
    const long = {
      name: 'CSV',
      rows: [['Title', 'Link'], ...Array.from({ length: 1500 }, (_, i) => [`Problem ${i}`, `https://x.com/problem-${i}`])],
    }
    const answer = fillRows(block('PDF', {}), [{ name: 'a.csv', sheets: [long] }])
    const { body } = splitExports(answer).files[0]!
    expect(body.split('\n')).toHaveLength(1502)
    const bytes = await makePdf({ title: 'All', markdown: body })
    expect(bytes.length).toBeGreaterThan(50_000)
  }, 60_000)

  it('says so when the rows cannot be copied', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const answer of [block('CSV', { columns: ['Salary'] }), '[[CSV: a]]\n[[ROWS: {broken\n[[/CSV]]']) {
      const filled = fillRows(answer, files)
      expect(filled).toContain('could not be copied')
      expect(filled).not.toContain('[[ROWS')
    }
  })

  it('is not ready to download until the rows are in', () => {
    expect(splitExports(block('CSV', {})).files[0]!.isComplete).toBe(false)
  })

  it('does not warn about the words of the request line', () => {
    const saved = verifyExports(block('CSV', { columns: ['Title'], limit: 25 }), 'Problems')
    expect(saved).toContain('[[/CSV]]')
  })
})
