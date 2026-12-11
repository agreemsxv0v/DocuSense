import { describe, expect, it } from 'vitest'
import { downsample, encodeWav, MAX_MS, SAMPLE_RATE, watchForPause } from './record'
import { NO_SPEECH_MS, PAUSE_MS } from './speech'

const LOUD = 0.2
const QUIET = 0.001

describe('knowing when the speaker has finished', () => {
  it('finishes after a pause, not during a short breath', () => {
    const check = watchForPause()
    expect(check(QUIET, 500)).toBe('listening')
    expect(check(LOUD, 1000)).toBe('listening')
    expect(check(QUIET, 1000 + PAUSE_MS - 1)).toBe('listening')
    expect(check(LOUD, 3500)).toBe('listening')
    expect(check(QUIET, 3500 + PAUSE_MS)).toBe('finished')
  })

  it('says so when nothing was ever said', () => {
    const check = watchForPause()
    expect(check(QUIET, NO_SPEECH_MS - 1)).toBe('listening')
    expect(check(QUIET, NO_SPEECH_MS)).toBe('silent')
  })

  it('does not record for ever when the noise never stops', () => {
    expect(watchForPause()(LOUD, MAX_MS)).toBe('finished')
  })
})

describe('making the sound file', () => {
  it('keeps a third of the samples going from 48 kHz to 16 kHz', () => {
    const result = downsample(new Float32Array(48_000).fill(0.5), 48_000)
    expect(result).toHaveLength(SAMPLE_RATE)
    expect(result[100]).toBeCloseTo(0.5)
  })

  it('writes a WAV header that matches the sound', () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 2]))
    const view = new DataView(wav.buffer)

    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe('RIFF')
    expect(new TextDecoder().decode(wav.slice(8, 12))).toBe('WAVE')
    expect(view.getUint32(24, true)).toBe(SAMPLE_RATE)
    expect(view.getUint32(40, true)).toBe(8)
    expect(wav).toHaveLength(52)
    // too loud a sample is held at the limit, not wrapped round
    expect(view.getInt16(50, true)).toBe(0x7fff)
  })
})
