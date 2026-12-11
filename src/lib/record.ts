// Records a spoken question, for browsers that cannot turn speech into text
// themselves. The recording is sent as WAV, which Gemini reads from any browser.

import { NO_SPEECH_MS, PAUSE_MS } from './speech'

export const SAMPLE_RATE = 16_000
// a question this long is plenty, and keeps the upload small
export const MAX_MS = 60_000
// how loud counts as speaking, from 0 (silent) to 1
const SPEAKING = 0.01
const CHECK_EVERY_MS = 100

export const canRecord = () =>
  typeof window !== 'undefined' &&
  typeof MediaRecorder !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia)

const loudnessOf = (samples: Float32Array) =>
  Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / (samples.length || 1))

/**
 * True when some moment of a recording is loud enough to be speech. Asked about
 * silence, Gemini makes words up, so silence is never sent to it.
 */
export const hasSpeech = (wav: ArrayBuffer) => {
  const samples = Float32Array.from(
    new Int16Array(wav.slice(44, 44 + Math.floor((wav.byteLength - 44) / 2) * 2)),
    (value) => value / 0x7fff
  )
  const tenth = SAMPLE_RATE / 10
  for (let i = 0; i < samples.length; i += tenth) {
    if (loudnessOf(samples.subarray(i, i + tenth)) >= SPEAKING) return true
  }
  return false
}

/**
 * Decides when the speaker has finished. Give it the loudness every so often,
 * with the time since the start: "finished" after a pause, "silent" if nothing
 * was ever said.
 */
export const watchForPause = () => {
  let spokeAt: number | null = null

  return (loudness: number, at: number): 'listening' | 'finished' | 'silent' => {
    if (loudness >= SPEAKING) spokeAt = at
    if (spokeAt === null) return at >= NO_SPEECH_MS ? 'silent' : 'listening'
    return at - spokeAt >= PAUSE_MS || at >= MAX_MS ? 'finished' : 'listening'
  }
}

/** Fewer samples a second, by averaging the ones that fall together. */
export const downsample = (samples: Float32Array, from: number, to = SAMPLE_RATE) => {
  if (from <= to) return samples
  const ratio = from / to
  const result = new Float32Array(Math.floor(samples.length / ratio))
  for (let i = 0; i < result.length; i++) {
    const start = Math.floor(i * ratio)
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio))
    let sum = 0
    for (let j = start; j < end; j++) sum += samples[j]!
    result[i] = sum / (end - start)
  }
  return result
}

/** A 16-bit mono WAV file. */
export const encodeWav = (samples: Float32Array, rate = SAMPLE_RATE) => {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at: number, value: string) =>
    Array.from(value).forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)))

  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // plain samples, not compressed
  view.setUint16(22, 1, true) // one channel
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((sample, i) =>
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 0x7fff, true)
  )

  return new Uint8Array(view.buffer)
}

/**
 * Reports how loud the microphone is, to draw it. Only for looks, so it stays
 * quiet if the microphone cannot be had. Returns a function that lets it go.
 */
export const meter = (onLevel: (level: number) => void) => {
  let stream: MediaStream | null = null
  let context: AudioContext | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let isOver = false

  const begin = async () => {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (isOver) return stream.getTracks().forEach((track) => track.stop())
    context = new AudioContext()
    await context.resume()
    if (isOver) return
    const analyser = context.createAnalyser()
    context.createMediaStreamSource(stream).connect(analyser)
    const wave = new Float32Array(analyser.fftSize)
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(wave)
      onLevel(loudnessOf(wave))
    }, CHECK_EVERY_MS)
  }

  begin().catch((error) => console.warn('No sound level to show', error))

  return () => {
    isOver = true
    clearInterval(timer)
    stream?.getTracks().forEach((track) => track.stop())
    context?.close().catch(() => {})
    context = null
  }
}

/**
 * Records until a pause, or until stop() is called. `onDone` gets the WAV file;
 * `onError` the same kind of word the browser's own speech-to-text uses.
 * `onEnd` always comes first, when the microphone is let go. `onStopped` comes
 * just before it when there is a recording to send, and `onLevel` reports how
 * loud it is while recording.
 */
export const record = ({
  onDone,
  onError,
  onEnd,
  onStopped,
  onLevel,
}: {
  onDone: (wav: Uint8Array) => void
  onError: (error: string) => void
  onEnd: () => void
  onStopped?: () => void
  onLevel?: (level: number) => void
}) => {
  let recorder: MediaRecorder | null = null
  let context: AudioContext | null = null
  let stream: MediaStream | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let isOver = false
  let isDropped = false

  const release = () => {
    clearInterval(timer)
    stream?.getTracks().forEach((track) => track.stop())
    if (!isOver) {
      isOver = true
      onEnd()
    }
  }

  const close = () => {
    context?.close().catch(() => {})
    context = null
  }

  /** Ends at once and sends nothing. */
  const cancel = () => {
    if (isOver) return
    isDropped = true
    if (recorder?.state === 'recording') recorder.stop()
    release()
    close()
  }

  /** Ends and sends what was said. */
  const stop = () => {
    // not recording yet, so there is nothing to send
    if (!recorder) return cancel()
    if (recorder.state === 'recording') recorder.stop()
  }

  const begin = async () => {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    // cancelled while the browser was asking for permission
    if (isDropped) return stream.getTracks().forEach((track) => track.stop())

    context = new AudioContext()
    await context.resume()
    if (isDropped) return
    const analyser = context.createAnalyser()
    context.createMediaStreamSource(stream).connect(analyser)

    const pieces: Blob[] = []
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (event) => pieces.push(event.data)
    recorder.onstop = async () => {
      if (isDropped) return
      onStopped?.()
      release()
      try {
        const audio = await context!.decodeAudioData(await new Blob(pieces).arrayBuffer())
        onDone(encodeWav(downsample(audio.getChannelData(0), audio.sampleRate)))
      } catch (error) {
        console.error('Could not read the recording', error)
        onError('failed')
      } finally {
        close()
      }
    }
    recorder.start()

    const check = watchForPause()
    const wave = new Float32Array(analyser.fftSize)
    const startedAt = Date.now()
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(wave)
      const loudness = loudnessOf(wave)
      onLevel?.(loudness)
      const state = check(loudness, Date.now() - startedAt)
      if (state === 'finished') stop()
      if (state === 'silent') {
        cancel()
        onError('no-speech')
      }
    }, CHECK_EVERY_MS)
  }

  begin().catch((error) => {
    console.error('Could not record', error)
    cancel()
    onError((error as Error).name === 'NotAllowedError' ? 'not-allowed' : 'failed')
  })

  return { stop, cancel }
}
