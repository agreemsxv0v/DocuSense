import { describe, expect, it } from 'vitest'
import { byCodes, combine, KEYWORD_EXTRA, rankByKeywords } from './hybrid'

const texts = [
  '[Page 1]\nThe pump reports low pressure. Replace the gasket. Work order WO73000.',
  '[Page 2]\nThe valve does not respond. Fault E-4107: clean the contacts. Work order WO73013.',
  '[Page 3]\nThe fan vibrates loudly. Tighten the coupling. Work order WO73026.',
  '[Page 4]\nThe relay draws too much current. Swap the fuses. Work order WO73039.',
]

describe('codes in the question', () => {
  const machines = ['HX-100 faults: E-37 is a jam.', 'HX-200 pressure is 6 bar.', 'HX-200 faults: E-37 is a hot motor.']
  const question = 'What does fault E-37 mean on the HX-200?'

  it('moves the passage with most of them first and drops none', () => {
    expect(byCodes(question, machines)).toEqual([machines[2], machines[0], machines[1]])
  })

  it('does not take a code for one that only starts the same', () => {
    expect(byCodes('load of the KY-55', ['KY-55S 1 kg', 'KY-550 2 kg', 'KY-55 3 kg'])[0]).toBe('KY-55 3 kg')
  })

  it('keeps the order when the question has no code', () => {
    expect(byCodes('which motor is hot, after 37 days?', machines)).toEqual(machines)
  })

  it('puts one that only the words found first, when it alone has the code', () => {
    const { passages } = combine('WO73039', texts, [texts[0]!, texts[2]!])

    expect(passages).toEqual([texts[3], texts[0], texts[2]])
  })

  it('keeps what is shown with each passage in step', () => {
    const { passages, found } = combine(question, machines, machines)

    expect(passages[0]).toBe(machines[2])
    expect(found.map((one) => one.text)).toEqual(passages)
  })
})

describe('keyword search', () => {
  it('finds the passage with an exact code', () => {
    expect(rankByKeywords('which fault needs work order WO73039?', texts, 8)[0]).toBe(3)
  })

  it('finds a hyphenated code, whole or by its number', () => {
    expect(rankByKeywords('what is E-4107', texts, 8)).toEqual([1])
    expect(rankByKeywords('what is error 4107', texts, 8)).toEqual([1])
  })

  it('treats a plural as the same word', () => {
    expect(rankByKeywords('when do I swap a fuse', texts, 8)).toEqual([3])
  })

  it('ignores words that every passage has, and words none has', () => {
    expect(rankByKeywords('what is the work order', texts, 8)).toEqual([])
    expect(rankByKeywords('tell me about holidays', texts, 8)).toEqual([])
    expect(rankByKeywords('', texts, 8)).toEqual([])
  })

  it('is not thrown off by the page number written on each passage', () => {
    expect(rankByKeywords('page 3', texts, 8)).toEqual([])
  })
})

describe('combining both searches', () => {
  it('keeps everything found by meaning and adds what only the words found', () => {
    const { passages, found } = combine('swap fuses', texts, [texts[0]!, texts[2]!])

    expect(passages).toEqual([texts[0], texts[2], texts[3]])
    expect(found.map(({ page, meaning, keyword }) => [page, meaning, keyword])).toEqual([
      [1, true, false],
      [3, true, false],
      [4, false, true],
    ])
  })

  it('calls a passage strong when both searches found it', () => {
    const { found } = combine('gasket', texts, [texts[1]!, texts[0]!, texts[2]!, texts[3]!])

    expect(found.map((f) => f.strength)).toEqual([2, 3, 1, 1])
  })

  it('adds only a few', () => {
    const many = Array.from({ length: 30 }, (_, i) => (i < 8 ? `gasket ${i}` : `other text ${i}`))
    const { passages } = combine('gasket', many, many.slice(10, 18))

    expect(passages).toHaveLength(8 + KEYWORD_EXTRA)
  })

  it('shows the part of a long passage that has the word', () => {
    const long = `[Page 7]\n${'filler words here. '.repeat(40)}The serial is ZX-991. ${'more filler. '.repeat(40)}`
    const [first] = combine('serial ZX-991', [long], [long], 'manual.pdf').found

    expect(first).toMatchObject({ page: 7, file: 'manual.pdf' })
    expect(first!.text).toContain('ZX-991')
    expect(first!.text.length).toBeLessThanOrEqual(140)
  })

  it('has no page for files without pages', () => {
    expect(combine('x', ['just text'], ['just text']).found[0]!.page).toBeNull()
  })
})
