import { useCallback, useEffect, useRef, useState } from 'react'
import { addSpoken, getRecognition, listen, speechProblem } from '@/lib/speech'
import { useToast } from '../ui/use-toast'

/** Writes what is spoken into the question box, after anything already typed. */
export const useVoiceInput = (typed: string, onText: (text: string) => void) => {
    const [isSupported, setIsSupported] = useState(false)
    const [isListening, setIsListening] = useState(false)
    const current = useRef<ReturnType<typeof listen> | null>(null)
    const { toast } = useToast()

    // only the browser knows, so the server renders without the button
    useEffect(() => setIsSupported(Boolean(getRecognition())), [])

    /** Stops at once and ignores anything still on its way. */
    const cancel = useCallback(() => current.current?.cancel(), [])

    useEffect(() => cancel, [cancel])

    const start = () => {
        const Recognition = getRecognition()
        if (!Recognition) return
        cancel()

        const recognition = new Recognition()
        recognition.lang = navigator.language
        // words appear while they are being said
        recognition.interimResults = true

        try {
            current.current = listen(recognition, {
                onText: (spoken) => onText(addSpoken(typed, spoken)),
                onError: (error) => {
                    const problem = speechProblem(error)
                    if (problem) toast({ title: 'Voice input', description: problem, variant: 'destructive' })
                },
                onEnd: () => {
                    current.current = null
                    setIsListening(false)
                },
            })
            setIsListening(true)
        } catch (error) {
            console.error('Could not start voice input', error)
        }
    }

    /** Finishes the sentence being heard. */
    const stop = () => current.current?.stop()

    return { isSupported, isListening, start, stop, cancel }
}
