'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useToast } from '../ui/use-toast'
import { toPlainText } from '@/lib/plain-text'

/** Copies an answer, ready to paste into a message or an email. */
const CopyButton = ({ markdown }: { markdown: string }) => {
    const [isCopied, setIsCopied] = useState(false)
    const { toast } = useToast()

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(toPlainText(markdown))
            setIsCopied(true)
            setTimeout(() => setIsCopied(false), 2000)
        } catch (error) {
            console.error('Could not copy', error)
            toast({ title: 'Could not copy', description: 'Select the text and copy it instead.', variant: 'destructive' })
        }
    }

    return (
        <button
            type='button'
            onClick={copy}
            className='-ml-1 flex items-center gap-1 rounded px-1 py-0.5 hover:bg-black/5 dark:hover:bg-white/10'>
            {isCopied ? <Check className='h-3.5 w-3.5' /> : <Copy className='h-3.5 w-3.5' />}
            {isCopied ? 'Copied' : 'Copy'}
        </button>
    )
}

export default CopyButton
