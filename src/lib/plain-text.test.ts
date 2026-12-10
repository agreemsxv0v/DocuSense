import { describe, expect, it } from 'vitest'
import { toPlainText } from './plain-text'

describe('toPlainText', () => {
  it('drops heading, bold and code marks but keeps the words and lists', () => {
    expect(toPlainText('## Findings\n\n- **Vitamin D:** `11.19` ng/ml\n')).toBe(
      'Findings\n\n- Vitamin D: 11.19 ng/ml'
    )
  })
  it('leaves the inside of a code block as it is', () => {
    expect(toPlainText('Run:\n```py\n# a comment\nx = 2 ** 3\n```\n')).toBe('Run:\n# a comment\nx = 2 ** 3')
  })
})
