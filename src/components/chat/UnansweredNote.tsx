'use client'

import { AlertCircle, Loader2, RotateCcw } from 'lucide-react'
import { useContext, useEffect, useState } from 'react'
import { STILL_WRITING_MS, unansweredState } from '@/lib/unanswered'
import { ChatContext } from './ChatContext'

const TEXT = {
    stopped: 'You stopped this answer.',
    failed: 'No answer: something went wrong while writing it.',
    lost: 'No answer: the connection dropped, or it took too long.',
}

/** Says why a question has no answer under it, instead of leaving it blank. */
const UnansweredNote = ({
    question,
}: {
    question: { id: string; text: unknown; retrieval?: string | null; createdAt: string | Date }
}) => {
    const { retryQuestion, isSending } = useContext(ChatContext)
    const state = unansweredState(question)

    // once the server can no longer be writing it, say so without waiting for anything else to change
    const [, setNow] = useState(0)
    useEffect(() => {
        if (state !== 'writing') return
        const left = new Date(question.createdAt).getTime() + STILL_WRITING_MS - Date.now()
        const timer = setTimeout(() => setNow(Date.now()), Math.max(0, left) + 100)
        return () => clearTimeout(timer)
    }, [state, question.createdAt])

    if (state === 'writing') {
        return (
            <p role='status' className='-mt-1 flex items-center justify-end gap-1.5 pr-1 text-xs text-zinc-500 sm:pr-11 dark:text-zinc-400'>
                <Loader2 className='h-3.5 w-3.5 shrink-0 animate-spin text-blue-500' />
                Still writing the answer. It will appear here when it is ready.
            </p>
        )
    }

    return (
        <p className='-mt-1 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 pr-1 text-xs text-zinc-500 sm:pr-11 dark:text-zinc-400'>
            <span className='flex items-center gap-1.5'>
                <AlertCircle className='h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400' />
                {TEXT[state]}
            </span>
            {typeof question.text === 'string' ? (
                <button
                    type='button'
                    disabled={isSending}
                    onClick={() => retryQuestion(question.id, question.text as string)}
                    className='flex items-center gap-1 py-1 font-medium text-blue-600 underline disabled:opacity-50 dark:text-blue-400'>
                    <RotateCcw className='h-3 w-3' />
                    Ask again
                </button>
            ) : null}
        </p>
    )
}

export default UnansweredNote
