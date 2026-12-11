import { useCallback, useEffect, useRef, useState } from 'react'
import { canRecord, record } from '@/lib/record'
import { addSpoken, getRecognition, listen, speechProblem } from '@/lib/speech'
import { useToast } from '../ui/use-toast'

// the browser has the button but no working speech-to-text behind it, as in Brave
const NO_SERVICE = ['network', 'service-not-allowed']

// once it has failed like that, go straight to recording
let browserCannot = false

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
    const current = useRef<{ stop: () => void; cancel: () => void } | null>(null)
    const upload = useRef<AbortController>()
    const { toast } = useToast()

    // only the browser knows, so the server renders without the button
    useEffect(() => setIsSupported(Boolean(getRecognition()) || canRecord()), [])

    /** Stops at once and ignores anything still on its way. */
    const cancel = useCallback(() => {
        current.current?.cancel()
        upload.current?.abort()
        setIsWriting(false)
    }, [])

    useEffect(() => cancel, [cancel])

    const showProblem = (problem: string | null) => {
        if (problem) toast({ title: 'Voice input', description: problem, variant: 'destructive' })
    }

    const ended = () => {
        current.current = null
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
        current.current = record({
            onDone: writeDown,
            onError: (error) => showProblem(speechProblem(error)),
            onEnd: ended,
        })
        setIsListening(true)
    }

    const start = () => {
        cancel()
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
                onText: (spoken) => onText(addSpoken(typed, spoken)),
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
            setIsListening(true)
        } catch (error) {
            console.error('Could not start voice input', error)
        }
    }

    /** Finishes the sentence being heard. */
    const stop = () => current.current?.stop()

    return { isSupported, isListening, isWriting, start, stop, cancel }
}
