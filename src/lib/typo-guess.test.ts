import { describe, expect, it } from 'vitest'
import { canTellGuess, dropFalseTypoGuess, withoutFalseTypoGuess } from './typo-guess'
import { SYSTEM_PROMPT } from './prompt'

// the picture the question was about, as it was read
const shoes = 'Search in Myntra\nASICS GEL - XTEND Men Running Shoes\nMRP ₹5,999 ₹2,399 60% OFF!\nGet at ₹2,165\nIron Man 3 poster'
const report = 'Haemoglobin 13.2\nIron 60 ug/dL\nFerritin 25'

describe('dropFalseTypoGuess', () => {
  it('takes out "Assuming you meant iron" about shoes, the answer that was given', () => {
    const answer = '[[SOURCE: document]]\nAssuming you meant iron, the price of the ASICS GEL - XTEND Men Running Shoes is ₹2,399.'
    expect(dropFalseTypoGuess(answer, 'Tell me the price of shoes', 'ASICS GEL - XTEND Men Running Shoes ₹2,399')).toBe(
      '[[SOURCE: document]]\nThe price of the ASICS GEL - XTEND Men Running Shoes is ₹2,399.'
    )
  })

  it('keeps a real guess: the word is in the document and was not typed', () => {
    const answer = 'Assuming you meant iron, your iron is 60 ug/dL.'
    expect(dropFalseTypoGuess(answer, 'what is my icon level', report)).toBe(answer)
  })

  it('takes out a guess at a word the user typed as it is', () => {
    const answer = 'Assuming you meant shoes, they cost ₹2,399.'
    expect(dropFalseTypoGuess(answer, 'price of shoes', shoes)).toBe('They cost ₹2,399.')
  })

  it('matches whole words only: "iron" is not found inside "environment"', () => {
    expect(dropFalseTypoGuess('Assuming you meant iron. Nothing.', 'q', 'the environment')).toBe('Nothing.')
  })

  it('keeps a guess at several words, and one in quotes, when the document has them', () => {
    expect(dropFalseTypoGuess('Assuming you meant "Running Shoes", they cost ₹2,399.', 'runing shose', shoes)).toBe(
      'Assuming you meant "Running Shoes", they cost ₹2,399.'
    )
  })

  it('leaves every other answer alone', () => {
    for (const answer of ['The price is ₹2,399.', 'I am assuming you meant the second picture.', '[[SOURCE: document]]\nThe price is ₹2,399.']) {
      expect(dropFalseTypoGuess(answer, 'price', shoes)).toBe(answer)
    }
  })
})

describe('canTellGuess', () => {
  it('waits while the start could still be the phrase, or the source line is arriving', () => {
    expect(canTellGuess('')).toBe(false)
    expect(canTellGuess('Assum')).toBe(false)
    expect(canTellGuess('[[SOURCE: docu')).toBe(false)
    expect(canTellGuess('[[SOURCE: document]]\nAssuming you meant ir')).toBe(false)
  })

  it('knows at once when the answer starts otherwise, and once the guess is complete', () => {
    expect(canTellGuess('The')).toBe(true)
    expect(canTellGuess('[[SOURCE: document]]\nThe price')).toBe(true)
    expect(canTellGuess('Assuming you meant iron,')).toBe(true)
  })

  it('stops waiting after a while, whatever comes', () => {
    expect(canTellGuess(`Assuming you meant ${'x'.repeat(200)}`)).toBe(true)
  })
})

describe('withoutFalseTypoGuess', () => {
  const streamOf = (pieces: string[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece))
        controller.close()
      },
    })
  const read = async (stream: ReadableStream<Uint8Array>) => {
    let text = ''
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return text + decoder.decode()
      text += decoder.decode(value, { stream: true })
    }
  }

  it('never shows the wrong guess, even when it arrives in small pieces', async () => {
    const pieces = ['[[SOURCE: doc', 'ument]]\nAssum', 'ing you meant ', 'iron, the price', ' is ₹2,399.']
    expect(await read(withoutFalseTypoGuess(streamOf(pieces), 'Tell me the price of shoes', shoes.replace(/Iron Man 3 poster/, '')))).toBe(
      '[[SOURCE: document]]\nThe price is ₹2,399.'
    )
  })

  it('passes an ordinary answer through unchanged', async () => {
    const pieces = ['The price', ' is ₹2,399', ' (MRP ₹5,999).']
    expect(await read(withoutFalseTypoGuess(streamOf(pieces), 'price', shoes))).toBe('The price is ₹2,399 (MRP ₹5,999).')
  })

  it('keeps a real guess, and a short answer that ends early', async () => {
    expect(await read(withoutFalseTypoGuess(streamOf(['Assuming you meant iron, ', 'it is 60.']), 'my icon level', report))).toBe(
      'Assuming you meant iron, it is 60.'
    )
    expect(await read(withoutFalseTypoGuess(streamOf(['Assum']), 'q', report))).toBe('Assum')
  })
})

describe('the instructions', () => {
  it('give no real word as the example, which the model copied', () => {
    expect(SYSTEM_PROMPT).not.toContain('Assuming you meant iron')
    expect(SYSTEM_PROMPT).toContain('never name a word that is not in the document')
  })
})
