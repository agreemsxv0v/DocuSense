import { useContext, useState } from 'react'
import { CheckCircle2, AlertTriangle, ChevronDown } from 'lucide-react'
import { quotePage, type Quote } from '@/lib/quotes'
import { PageJumpContext } from '../PageJump'

/** The words the answer relies on, with whether they were found in the document. */
const QuoteNote = ({ quotes, isMultiFile }: { quotes: Quote[]; isMultiFile?: boolean }) => {
    const { showPage } = useContext(PageJumpContext)
    const [isOpen, setIsOpen] = useState(false)

    // quotes not checked yet are shown once they are
    const checked = quotes.filter(({ status }) => status !== 'pending')
    if (!checked.length) return null

    // all found: one line, opened with a click. Words not found are always shown in full.
    if (!isOpen && checked.every(({ status }) => status === 'ok')) {
        return (
            <button
                type='button'
                onClick={() => setIsOpen(true)}
                aria-expanded={false}
                title='Show the quoted words'
                className='mt-2 flex w-full items-center gap-1.5 border-t border-zinc-300 pt-1.5 text-left text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-300'>
                <CheckCircle2 className='h-3.5 w-3.5 shrink-0 text-green-600 dark:text-green-400' />
                <span className='min-w-0 truncate italic'>
                    {checked.map((quote) => `\u201c${quote.text}\u201d${quote.where ? ` (${quote.where})` : ''}`).join(' \u00b7 ')}
                </span>
                <ChevronDown className='ml-auto h-3.5 w-3.5 shrink-0' />
            </button>
        )
    }

    return (
        <div className={`relative mt-2 space-y-1.5 border-t border-zinc-300 pt-1.5 text-xs dark:border-zinc-700 ${isOpen ? 'pr-5' : ''}`}>
            {isOpen ? (
                <button
                    type='button'
                    onClick={() => setIsOpen(false)}
                    aria-expanded
                    aria-label='Show the quoted words on one line'
                    className='absolute right-0 top-1 rounded p-0.5 text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10'>
                    <ChevronDown className='h-3.5 w-3.5 rotate-180' />
                </button>
            ) : null}
            {checked.map((quote, i) => {
                const target = quote.status === 'ok' ? quotePage(quote.where) : null
                const found = (
                    <>
                        <CheckCircle2 className='mt-0.5 h-3.5 w-3.5 shrink-0 text-green-600 dark:text-green-400' />
                        <span className='min-w-0'>
                            <span className='italic break-words'>&ldquo;{quote.text}&rdquo;</span>
                            {quote.where ? (
                                <span
                                    className={`ml-1 whitespace-nowrap ${target ? 'font-medium text-blue-600 underline dark:text-blue-400' : 'text-zinc-500 dark:text-zinc-400'}`}>
                                    ({quote.where})
                                </span>
                            ) : null}
                        </span>
                    </>
                )

                if (target) {
                    return (
                        <button
                            key={i}
                            type='button'
                            title={`Show page ${target.page}`}
                            onClick={() => showPage({ ...target, quote: quote.text })}
                            className='flex w-full items-start gap-1.5 rounded text-left text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/5'>
                            {found}
                        </button>
                    )
                }

                return quote.status === 'ok' ? (
                    <p key={i} className='flex items-start gap-1.5 text-zinc-600 dark:text-zinc-300'>
                        {found}
                    </p>
                ) : (
                    <p key={i} className='flex items-start gap-1.5 text-amber-700 dark:text-amber-400'>
                        <AlertTriangle className='mt-0.5 h-3.5 w-3.5 shrink-0' />
                        <span className='min-w-0 break-words'>
                            These words are not in {isMultiFile ? 'your files' : 'your document'}, so check this answer
                            yourself: <span className='italic'>&ldquo;{quote.text}&rdquo;</span>
                        </span>
                    </p>
                )
            })}
        </div>
    )
}

export default QuoteNote
