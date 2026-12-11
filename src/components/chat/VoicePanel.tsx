'use client'

import { MutableRefObject, useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Check, Loader2, X } from 'lucide-react'
import { Button } from '../ui/button'
import { DialogOverlay, DialogPortal } from '../ui/dialog'
import type { useVoiceInput } from './useVoiceInput'

// bars on each side of the middle one
const SIDE_BARS = 12
const TICK_MS = 80

/** Bars that rise with the voice, spreading out from the middle, and lie flat in silence. */
const SoundWave = ({ level }: { level: MutableRefObject<number> }) => {
    const [heights, setHeights] = useState<number[]>(() => Array(SIDE_BARS + 1).fill(0))

    useEffect(() => {
        const timer = setInterval(() => {
            // the first part is just the noise of the room
            const now = Math.min(1, Math.max(0, level.current - 0.008) * 10)
            // dies down by itself unless a new reading comes in
            level.current *= 0.85
            setHeights((old) => [now, ...old.slice(0, -1)])
        }, TICK_MS)
        return () => clearInterval(timer)
    }, [level])

    return (
        <div aria-hidden className='flex h-16 items-center justify-center gap-1'>
            {Array.from({ length: SIDE_BARS * 2 + 1 }, (_, i) => {
                const fromMiddle = Math.abs(i - SIDE_BARS)
                // taller in the middle, and uneven like a real voice
                const size = (1 - fromMiddle / (SIDE_BARS * 1.5)) * (i % 2 ? 0.7 : 1)
                return (
                    <span
                        key={i}
                        className='w-1.5 rounded-full bg-blue-600 transition-[height] duration-100 dark:bg-blue-500'
                        style={{ height: 6 + heights[fromMiddle]! * size * 58 }}
                    />
                )
            })}
        </div>
    )
}

type Props = {
    voice: ReturnType<typeof useVoiceInput>
    /** called once the panel has closed */
    onClosed?: () => void
}

/** Shown while speaking: a sheet at the bottom of a phone, a box in the middle of a computer. */
const VoicePanel = ({ voice, onClosed }: Props) => {
    const { isListening, isWriting, isRecording, heard, level, stop, discard } = voice
    const done = useRef<HTMLButtonElement>(null)

    return (
        <Dialog.Root
            open={isListening || isWriting}
            onOpenChange={(isOpen) => {
                if (!isOpen) discard()
            }}>
            <DialogPortal>
                <DialogOverlay />
                <Dialog.Content
                    // a stray tap must not throw away what was said
                    onInteractOutside={(e) => e.preventDefault()}
                    onOpenAutoFocus={(e) => {
                        e.preventDefault()
                        done.current?.focus()
                    }}
                    onCloseAutoFocus={(e) => {
                        if (!onClosed) return
                        e.preventDefault()
                        onClosed()
                    }}
                    className='fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-4 rounded-t-3xl border border-zinc-200 bg-white px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 shadow-2xl data-[state=open]:animate-in data-[state=open]:fade-in-0 max-sm:data-[state=open]:slide-in-from-bottom dark:border-zinc-800 dark:bg-zinc-900 sm:inset-x-0 sm:bottom-auto sm:top-1/4 sm:mx-auto sm:max-w-md sm:rounded-3xl'>
                    <Dialog.Title className='text-lg font-semibold'>
                        {isListening ? 'Listening...' : 'Writing down what you said...'}
                    </Dialog.Title>

                    {isListening ? (
                        <SoundWave level={level} />
                    ) : (
                        <div className='flex h-16 items-center'>
                            <Loader2 className='h-8 w-8 animate-spin text-blue-600' />
                        </div>
                    )}

                    {/* upside down, so the newest words stay in view */}
                    <div className='flex max-h-28 min-h-[3rem] w-full flex-col-reverse overflow-y-auto'>
                        <Dialog.Description aria-live='polite' className='text-center text-base text-zinc-600 dark:text-zinc-300'>
                            {heard ||
                                (isRecording
                                    ? 'Speak your question. The words appear when you finish.'
                                    : 'Speak your question.')}
                        </Dialog.Description>
                    </div>

                    <div className='flex w-full gap-3'>
                        <Button type='button' variant='outline' onClick={discard} className='h-12 flex-1 rounded-full'>
                            <X className='mr-2 h-4 w-4' />
                            Cancel
                        </Button>
                        <Button
                            type='button'
                            ref={done}
                            disabled={!isListening}
                            onClick={stop}
                            className='h-12 flex-1 rounded-full'>
                            <Check className='mr-2 h-4 w-4' />
                            Done
                        </Button>
                    </div>
                </Dialog.Content>
            </DialogPortal>
        </Dialog.Root>
    )
}

export default VoicePanel
