'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useToast } from '../ui/use-toast'
import { toPlainText } from '@/lib/plain-text'

/** Copies an answer, ready to paste into a message or an email. */
const CopyButton = ({ markdown, className = '' }: { markdown: string; className?: string }) => {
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
            aria-label={isCopied ? 'Copied' : 'Copy the answer'}
            title={isCopied ? 'Copied' : 'Copy'}
            className={`flex items-center justify-center rounded-md p-1.5 text-zinc-500 hover:bg-black/5 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100 ${className}`}>
            {isCopied ? <Check className='h-4 w-4 text-green-600 dark:text-green-400' /> : <Copy className='h-4 w-4' />}
        </button>
    )
}

export default CopyButton
