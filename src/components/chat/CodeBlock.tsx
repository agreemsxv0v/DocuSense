'use client'

import { Check, Copy } from 'lucide-react'
import { ComponentPropsWithoutRef, isValidElement, useRef, useState } from 'react'

/** A code block with its language and a button to copy it. */
const CodeBlock = ({ children, ...props }: ComponentPropsWithoutRef<'pre'>) => {
    const preRef = useRef<HTMLPreElement>(null)
    const [isCopied, setIsCopied] = useState(false)

    // markdown puts the language on the code inside, as "language-cpp"
    const language = isValidElement<{ className?: string }>(children)
        ? children.props.className?.replace('language-', '')
        : undefined

    const copy = async () => {
        await navigator.clipboard.writeText(preRef.current?.textContent?.replace(/\n$/, '') ?? '')
        setIsCopied(true)
        setTimeout(() => setIsCopied(false), 2000)
    }

    return (
        <div className='my-2 overflow-hidden rounded-md border border-zinc-700'>
            <div className='flex items-center justify-between bg-zinc-900 px-3 py-1 text-xs text-zinc-400'>
                <span>{language ?? 'code'}</span>
                <button
                    type='button'
                    onClick={copy}
                    className='flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-zinc-700 hover:text-zinc-100'>
                    {isCopied ? <Check className='h-3.5 w-3.5' /> : <Copy className='h-3.5 w-3.5' />}
                    {isCopied ? 'Copied' : 'Copy'}
                </button>
            </div>
            <pre {...props} ref={preRef} className='!my-0 !rounded-none'>
                {children}
            </pre>
        </div>
    )
}

export default CodeBlock
