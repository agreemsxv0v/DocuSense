import { useContext } from 'react'
import { CheckCircle2, AlertTriangle } from 'lucide-react'
import { quotePage, type Quote } from '@/lib/quotes'
import { PageJumpContext } from '../PageJump'

/** The words the answer relies on, with whether they were found in the document. */
const QuoteNote = ({ quotes, isMultiFile }: { quotes: Quote[]; isMultiFile?: boolean }) => {
    const { showPage } = useContext(PageJumpContext)

    // quotes not checked yet are shown once they are
    const checked = quotes.filter(({ status }) => status !== 'pending')
    if (!checked.length) return null

    return (
        <div className='mt-2 space-y-1.5 border-t border-zinc-300 pt-1.5 text-xs dark:border-zinc-700'>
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
