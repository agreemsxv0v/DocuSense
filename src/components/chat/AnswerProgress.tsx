'use client'

import { useContext, useEffect, useState } from 'react'
import type { ChatStep } from '@/types/chat'
import StepList from '../StepList'
import { ChatContext } from './ChatContext'

const LABELS: Record<ChatStep, string> = {
    reading: 'Reading your question',
    opening: 'Opening the document',
    searching: 'Searching the document',
    preparing: 'Preparing the document (first question only)',
    writing: 'Writing the answer',
}

// a wait shorter than this needs no clock
const SHOW_TIME_AFTER_S = 10
// past this, a long wait is explained
const EXPLAIN_AFTER_S = 30

/** Seconds since the component appeared, counting up. */
const useSeconds = () => {
    const [seconds, setSeconds] = useState(0)
    useEffect(() => {
        const start = Date.now()
        const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
        return () => clearInterval(timer)
    }, [])
    return seconds
}

/** Shows what the server is doing until the answer starts to appear, and for how long. */
const AnswerProgress = () => {
    const { steps, isMultiFile } = useContext(ChatContext)
    const seconds = useSeconds()

    // searching and preparing only happen for large files
    const order: ChatStep[] = ['reading', 'opening']
    if (steps.includes('searching')) order.push('searching')
    if (steps.includes('preparing')) order.push('preparing')
    order.push('writing')
    const latest = steps[steps.length - 1] ?? 'reading'

    const labels = order.map((step) =>
        isMultiFile ? LABELS[step].replace('the document', 'the files') : LABELS[step]
    )

    const current = order.indexOf(latest)
    // so a long wait does not look stuck
    if (seconds >= SHOW_TIME_AFTER_S) labels[current] = `${labels[current]} · ${seconds} s`

    return (
        <div className='flex flex-col gap-2'>
            <StepList steps={labels} current={current} />
            {seconds >= EXPLAIN_AFTER_S ? (
                <p className='text-xs text-zinc-500 dark:text-zinc-400'>
                    Long answers can take a minute or two. If you leave this page, the answer is still saved and will be here when you come back.
                </p>
            ) : null}
        </div>
    )
}

export default AnswerProgress
