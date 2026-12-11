import { useCallback, useEffect, useRef, useState } from 'react'
import { canRecord, meter, record } from '@/lib/record'
import { addSpoken, getRecognition, listen, speechProblem } from '@/lib/speech'
import { useToast } from '../ui/use-toast'

// the browser has the button but no working speech-to-text behind it, as in Brave
const NO_SERVICE = ['network', 'service-not-allowed']

// once it has failed like that, go straight to recording
let browserCannot = false

// how far the sound wave jumps for new words, where the real loudness is unknown
const WORD_LEVEL = 0.1

/**
 * Writes what is spoken into the question box, after anything already typed.
 * The browser turns it into text where it can; otherwise it is recorded and
 * Gemini writes it down.
 */
export const useVoiceInput = (typed: string, onText: (text: string) => void) => {
    const [isSupported, setIsSupported] = useState(false)
    const [isListening, setIsListening] = useState(false)
    /** a recording is being turned into text */
    const [isWriting, setIsWriting] = useState(false)
    /** recording, so the words only appear at the end */
    const [isRecording, setIsRecording] = useState(false)
    /** the words heard so far */
    const [heard, setHeard] = useState('')
    /** how loud it is now, for the sound wave. A ref, as it changes many times a second */
    const level = useRef(0)
    const current = useRef<{ stop: () => void; cancel: () => void } | null>(null)
    const upload = useRef<AbortController>()
    const stopMeter = useRef<() => void>()
    // goes up on every cancel, so that anything older knows to say nothing
    const generation = useRef(0)
    /** what was in the box before speaking */
    const before = useRef('')
    const { toast } = useToast()

    // only the browser knows, so the server renders without the button
    useEffect(() => setIsSupported(Boolean(getRecognition()) || canRecord()), [])

    /** Stops at once and ignores anything still on its way. */
    const cancel = useCallback(() => {
        generation.current++
        current.current?.cancel()
        upload.current?.abort()
        stopMeter.current?.()
        setIsWriting(false)
    }, [])

    useEffect(() => cancel, [cancel])

    const showProblem = (problem: string | null) => {
        if (problem) toast({ title: 'Voice input', description: problem, variant: 'destructive' })
    }

    const ended = () => {
        current.current = null
        stopMeter.current?.()
        setIsListening(false)
    }

    const writeDown = async (wav: Uint8Array) => {
        const controller = new AbortController()
        upload.current = controller
        setIsWriting(true)
        try {
            const response = await fetch('/api/transcribe', {
                method: 'POST',
                headers: { 'Content-Type': 'audio/wav' },
                body: wav,
                signal: controller.signal,
            })
            if (!response.ok) throw new Error(await response.text())
            const { text } = await response.json()
            if (controller.signal.aborted) return
            if (text) onText(addSpoken(typed, text))
            else showProblem(speechProblem('no-speech'))
        } catch (error) {
            if (!controller.signal.aborted) showProblem((error as Error).message.slice(0, 200))
        } finally {
            if (upload.current === controller) setIsWriting(false)
        }
    }

    const startRecording = () => {
        const mine = generation.current
        current.current = record({
            onLevel: (loudness) => (level.current = loudness),
            // straight from listening to writing, so the panel does not blink shut
            onStopped: () => setIsWriting(true),
            onDone: (wav) => {
                if (mine === generation.current) writeDown(wav)
            },
            onError: (error) => {
                setIsWriting(false)
                showProblem(speechProblem(error))
            },
            onEnd: ended,
        })
        setIsRecording(true)
        setIsListening(true)
    }

    const start = () => {
        cancel()
        before.current = typed
        level.current = 0
        setHeard('')
        const Recognition = browserCannot ? null : getRecognition()
        if (!Recognition) {
            if (canRecord()) startRecording()
            return
        }

        const recognition = new Recognition()
        recognition.lang = navigator.language
        // words appear while they are being said
        recognition.interimResults = true
        let useBackup = false

        try {
            current.current = listen(recognition, {
                onText: (spoken) => {
                    level.current = WORD_LEVEL
                    setHeard(spoken)
                    onText(addSpoken(typed, spoken))
                },
                onError: (error) => {
                    if (NO_SERVICE.includes(error) && canRecord()) {
                        browserCannot = true
                        useBackup = true
                        return
                    }
                    showProblem(speechProblem(error))
                },
                onEnd: () => {
                    ended()
                    if (useBackup) startRecording()
                },
            })
            setIsRecording(false)
            setIsListening(true)
            // a computer can share the microphone to draw the real sound. Many phones
            // cannot, and speech-to-text would stop hearing
            if (canRecord() && window.matchMedia('(pointer: fine)').matches) {
                stopMeter.current = meter((loudness) => (level.current = loudness))
            }
        } catch (error) {
            console.error('Could not start voice input', error)
        }
    }

    /** Finishes the sentence being heard. */
    const stop = () => current.current?.stop()

    /** Stops, and puts the box back to how it was. */
    const discard = () => {
        cancel()
        onText(before.current)
    }

    return { isSupported, isListening, isWriting, isRecording, heard, level, start, stop, cancel, discard }
}
