import { describe, expect, it } from 'vitest'
import { splitQuotes, verifyQuotes, quotePage } from './quotes'

const handbook = `Section 4: Equipment

New hires receive a laptop budget of EUR 1,430. A separate desk monitor allowance of EUR 310 is available.

Section 9: Safety

In an emergency the fire assembly point is the blue bench behind Building C.`

const pdf = `[Page 1]
Welcome to the field guide.

[Page 3]
Flight limits. The Model X survey drone may not fly above a maximum altitude of 118 m.

---

[Page 6]
Store flight batteries at 12 to 18 degrees Celsius.`

const files = `=== FILE: contract-A.txt ===
Notice. Either party may end it with 60 days written notice.

=== FILE: contract-B.txt ===
Notice. Either party may end it with 90 days written notice.`

const ask = (quote: string) => `The answer.\n[[QUOTE: "${quote}"]]`

describe('verifyQuotes', () => {
  it('confirms words that are in the document', () => {
    const result = verifyQuotes(ask('laptop budget of EUR 1,430'), handbook)
    expect(result).toContain('[[QUOTE|ok||laptop budget of EUR 1,430]]')
  })

  it('does not confirm words that are not there', () => {
    const result = verifyQuotes(ask('laptop budget of EUR 2,000'), handbook)
    expect(result).toContain('[[QUOTE|no||laptop budget of EUR 2,000]]')
  })

  it('does not confirm a changed sentence', () => {
    expect(verifyQuotes(ask('The fire assembly point is the red bench'), handbook)).toContain('|no|')
  })

  it('ignores case, spacing, quote marks and dashes', () => {
    const result = verifyQuotes(
      '[[QUOTE: “the FIRE   assembly point is the blue bench   behind Building C”]]',
      handbook
    )
    expect(result).toContain('|ok|')
    expect(verifyQuotes(ask('maximum\naltitude of 118 m'), pdf)).toContain('|ok|')
  })

  it('names the page a PDF quote is on', () => {
    expect(verifyQuotes(ask('maximum altitude of 118 m'), pdf)).toContain('[[QUOTE|ok|page 3|')
    expect(verifyQuotes(ask('12 to 18 degrees Celsius'), pdf)).toContain('[[QUOTE|ok|page 6|')
  })

  it('names the file when several files were given', () => {
    expect(verifyQuotes(ask('90 days written notice'), files)).toContain('|ok|contract-B.txt|')
    expect(verifyQuotes(ask('60 days written notice'), files)).toContain('|ok|contract-A.txt|')
  })

  it('names file and page together', () => {
    const both = '=== FILE: guide.pdf ===\n[Page 2]\nThe torque is 47 N-m.'
    expect(verifyQuotes(ask('The torque is 47 N-m'), both)).toContain('|ok|guide.pdf, page 2|')
  })

  it('accepts a quote that leaves words out with "..."', () => {
    const result = verifyQuotes(ask('laptop budget ... EUR 1,430'), handbook)
    expect(result).toContain('|ok|')
    expect(verifyQuotes(ask('laptop budget ... EUR 9,999'), handbook)).toContain('|no|')
  })

  it('accepts words that run across a page break', () => {
    const split = '[Page 1]\nThe drone must be\n\n[Page 2]\nregistered before the first flight.'
    expect(verifyQuotes(ask('must be registered before'), split)).toContain('|ok||')
  })

  it('accepts a table row quoted with tabs, bars or a written-out \\t between its cells', () => {
    const table = '[Page 1]\nQuarter\n\nRevenue\n\nQ3\n\n2.47\n\nQ4\n\n2.31'
    for (const quote of ['Q3\t2.47', 'Q3 | 2.47', 'Q3\\t2.47', '| Q3 | 2.47 |']) {
      expect(verifyQuotes(ask(quote), table)).toContain('|ok|')
    }
    expect(verifyQuotes(ask('Q3\t2.99'), table)).toContain('|no|')
  })

  it('does not accept a very short quote', () => {
    expect(verifyQuotes(ask('the'), handbook)).toContain('|no|')
  })

  it('keeps at most three quotes', () => {
    const many = Array.from({ length: 5 }, () => '[[QUOTE: "laptop budget of EUR 1,430"]]').join('\n')
    expect(verifyQuotes(many, handbook).match(/\[\[QUOTE\|/g)).toHaveLength(3)
  })

  it('leaves an answer without quotes unchanged', () => {
    expect(verifyQuotes('[[SOURCE: general | x]] Canberra.', handbook)).toBe('[[SOURCE: general | x]] Canberra.')
  })

  it('cannot be tricked into breaking its own tag', () => {
    const result = verifyQuotes('[[QUOTE: "laptop budget ]] of EUR 1,430"]]', handbook)
    expect(splitQuotes(result).quotes.length).toBeGreaterThan(0)
  })
})

describe('splitQuotes', () => {
  it('separates checked quotes from the answer', () => {
    const saved = 'EUR 1,430.\n[[QUOTE|ok|page 3|laptop budget of EUR 1,430]]\n[[QUOTE|no||made up words here]]'
    expect(splitQuotes(saved)).toEqual({
      text: 'EUR 1,430.',
      quotes: [
        { status: 'ok', where: 'page 3', text: 'laptop budget of EUR 1,430' },
        { status: 'no', where: '', text: 'made up words here' },
      ],
    })
  })

  it('keeps the quote text exactly, including a vertical bar', () => {
    const [quote] = splitQuotes(verifyQuotes(ask('Name | Role'), 'Name | Role | Team')).quotes
    expect(quote).toMatchObject({ status: 'ok', text: 'Name | Role' })
  })

  it('treats a quote not checked yet as pending', () => {
    const { text, quotes } = splitQuotes('Answer.\n[[QUOTE: "some words"]]')
    expect(text).toBe('Answer.')
    expect(quotes).toEqual([{ status: 'pending', where: '', text: 'some words' }])
  })

  it('hides a quote that is still arriving', () => {
    for (const partial of ['Answer.\n[', 'Answer.\n[[', 'Answer.\n[[QUO', 'Answer.\n[[QUOTE: "some wor']) {
      expect(splitQuotes(partial).text).toBe('Answer.')
    }
  })

  it('leaves normal text and links alone', () => {
    const text = 'See [the guide](https://example.com) and item [2].'
    expect(splitQuotes(text)).toEqual({ text, quotes: [] })
  })
})

describe('quotePage', () => {
  it('reads the page, and the file in a chat about several', () => {
    expect(quotePage('page 3')).toEqual({ fileName: undefined, page: 3 })
    expect(quotePage('Report, final.pdf, page 12')).toEqual({ fileName: 'Report, final.pdf', page: 12 })
  })
  it('gives nothing for a file without pages', () => {
    expect(quotePage('')).toBeNull()
    expect(quotePage('notes.txt')).toBeNull()
  })
})

describe('quotes from text that runs words together', () => {
  // as read from a real PDF, where the space is lost at the end of a line
  const context = '[Page 5]\n\u25cfIPv4 Address:An IP address is a 32-bit dynamic addressof a node in the network. An\nIPv4 address has 4 octets of 8-bit each with eachnumber with a value up to 255.'
  const check = (quote: string) => verifyQuotes(`[[QUOTE: "${quote}"]]`, context)

  it('finds a correct quote, and its page', () => {
    expect(check('An IP address is a 32-bit dynamic address of a node in the network.')).toContain('[[QUOTE|ok|page 5|')
    expect(check('An IPv4 address has 4 octets of 8-bit each with each number with a value up to 255.')).toContain('[[QUOTE|ok|page 5|')
  })

  it('still catches a changed number or word', () => {
    expect(check('An IP address is a 64-bit dynamic address of a node in the network.')).toContain('[[QUOTE|no|')
    expect(check('An IP address is a 32-bit static address of a node in the network.')).toContain('[[QUOTE|no|')
  })

  it('does not join words for a very short quote', () => {
    expect(check('dress of a')).toContain('[[QUOTE|no|')
  })
})
