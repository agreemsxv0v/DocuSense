'use client'

import { useContext } from 'react'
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

/** Shows what the server is doing until the answer starts to appear. */
const AnswerProgress = () => {
    const { steps, isMultiFile } = useContext(ChatContext)

    // searching and preparing only happen for large files
    const order: ChatStep[] = ['reading', 'opening']
    if (steps.includes('searching')) order.push('searching')
    if (steps.includes('preparing')) order.push('preparing')
    order.push('writing')
    const latest = steps[steps.length - 1] ?? 'reading'

    const labels = order.map((step) =>
        isMultiFile ? LABELS[step].replace('the document', 'the files') : LABELS[step]
    )

    return <StepList steps={labels} current={order.indexOf(latest)} />
}

export default AnswerProgress
