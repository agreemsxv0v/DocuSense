import { describe, expect, it } from 'vitest'
import { fileState, PARTIAL_NOTICE, PARTLY_INDEXED } from './file-state'

describe('the state of a file', () => {
  it('tells the four states apart', () => {
    expect(fileState({ uploadStatus: 'PROCESSING', processingStage: 'INDEXING' })).toBe('processing')
    expect(fileState({ uploadStatus: 'PENDING', processingStage: null })).toBe('processing')
    expect(fileState({ uploadStatus: 'SUCCESS', processingStage: PARTLY_INDEXED })).toBe('partial')
    expect(fileState({ uploadStatus: 'SUCCESS', processingStage: null })).toBe('ready')
    expect(fileState({ uploadStatus: 'FAILED', processingStage: PARTLY_INDEXED })).toBe('failed')
  })

  it('does not take a step left over from processing for a partial index', () => {
    // files saved before this change kept their last step
    expect(fileState({ uploadStatus: 'SUCCESS', processingStage: 'INDEXING' })).toBe('ready')
    expect(fileState({ uploadStatus: 'SUCCESS' })).toBe('ready')
  })

  it('has a message that says the first question may take longer', () => {
    expect(PARTIAL_NOTICE).toMatch(/first question may take a few extra minutes/)
    expect(PARTIAL_NOTICE).toMatch(/ask again/)
  })
})
