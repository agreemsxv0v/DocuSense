import { describe, expect, it } from 'vitest'
import { findQuotePieces } from './highlight'

const page = ['Vital Parameters', 'Vitamin B12', '164', ' pg/ml', 'Concern', '', 'Iron studies', 'Test not taken']

describe('findQuotePieces', () => {
  it('finds a quote that runs over several pieces', () => {
    expect(findQuotePieces(page, 'Vitamin B12 164 pg/ml Concern')).toEqual([1, 2, 3, 4])
  })

  it('reads line breaks the model wrote out', () => {
    expect(findQuotePieces(page, 'Iron studies\\nTest not taken')).toEqual([6, 7])
  })

  it('finds part of a piece', () => {
    expect(findQuotePieces(page, 'not taken')).toEqual([7])
  })

  it('highlights both sides of words left out', () => {
    expect(findQuotePieces(page, 'Vitamin B12 ... Test not taken')).toEqual([1, 7])
  })

  it('finds the cells of a row one by one when their order differs', () => {
    expect(findQuotePieces(page, 'Test not taken | Iron studies')).toEqual([6, 7])
  })

  it('highlights nothing when the words are not there', () => {
    expect(findQuotePieces(page, 'Blood group O positive')).toEqual([])
    expect(findQuotePieces(page, '')).toEqual([])
  })
})
