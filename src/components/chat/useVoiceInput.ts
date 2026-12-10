import { useCallback, useEffect, useRef, useState } from 'react'
import { addSpoken, getRecognition, speechProblem, transcriptOf, type Recognition } from '@/lib/speech'
import { useToast } from '../ui/use-toast'

/** Writes what is spoken into the question box, after anything already typed. */
export const useVoiceInput = (typed: string, onText: (text: string) => void) => {
    const [isSupported, setIsSupported] = useState(false)
    const [isListening, setIsListening] = useState(false)
    const current = useRef<Recognition | null>(null)
    const { toast } = useToast()

    // only the browser knows, so the server renders without the button
    useEffect(() => setIsSupported(Boolean(getRecognition())), [])

    /** Stops at once and ignores anything still on its way. */
    const cancel = useCallback(() => {
        const recognition = current.current
        if (!recognition) return
        current.current = null
        recognition.onresult = recognition.onerror = recognition.onend = null
        recognition.abort()
        setIsListening(false)
    }, [])

    useEffect(() => cancel, [cancel])

    const start = () => {
        const Recognition = getRecognition()
        if (!Recognition) return
        cancel()

        const recognition = new Recognition()
        recognition.lang = navigator.language
        // words appear while they are being said
        recognition.interimResults = true
        recognition.onresult = (event) => onText(addSpoken(typed, transcriptOf(event.results)))
        recognition.onerror = (event) => {
            const problem = speechProblem(event.error)
            if (problem) toast({ title: 'Voice input', description: problem, variant: 'destructive' })
        }
        // it stops by itself after a pause
        recognition.onend = () => {
            current.current = null
            setIsListening(false)
        }

        try {
            recognition.start()
            current.current = recognition
            setIsListening(true)
        } catch (error) {
            console.error('Could not start voice input', error)
        }
    }

    /** Finishes the sentence being heard. */
    const stop = () => current.current?.stop()

    return { isSupported, isListening, start, stop, cancel }
}
