import { useContext, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { nameInQuote } from '@/lib/quotes'
import type { FoundPassage } from '@/lib/retrieval'
import { cn } from '@/lib/utils'
import { PageJumpContext } from '../PageJump'

const SHOWN_AT_FIRST = 3

const STRENGTH = {
    3: { label: 'strong', bar: 'w-full bg-green-500' },
    2: { label: 'good', bar: 'w-2/3 bg-blue-500' },
    1: { label: 'weak', bar: 'w-1/3 bg-zinc-400' },
}

const Badge = ({ children, title, className }: { children: string; title: string; className: string }) => (
    <span title={title} className={cn('rounded px-1.5 py-px text-[10px] font-medium', className)}>
        {children}
    </span>
)

/** The passages the search picked out for an answer, and why it picked each. */
const FoundPassages = ({ found }: { found: FoundPassage[] }) => {
    const { showPage } = useContext(PageJumpContext)
    const [isOpen, setIsOpen] = useState(false)
    const [showAll, setShowAll] = useState(false)

    // best first
    const sorted = [...found].sort((a, b) => b.strength - a.strength)
    const shown = showAll ? sorted : sorted.slice(0, SHOWN_AT_FIRST)

    return (
        <div className='mt-1 text-xs text-zinc-600 dark:text-zinc-300'>
            <button
                type='button'
                aria-expanded={isOpen}
                onClick={() => setIsOpen(!isOpen)}
                className='flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400'>
                <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', isOpen && 'rotate-90')} />
                How I found this
            </button>

            {isOpen && (
                <div className='mt-1.5 space-y-1.5'>
                    <ol className='space-y-1.5'>
                        {shown.map((passage, i) => {
                            const { page, file, text, meaning, keyword, strength } = passage
                            const content = (
                                <>
                                    <span className='flex flex-wrap items-center gap-1.5'>
                                        <span className='font-medium break-all'>
                                            {i + 1}. {file ? `${file}${page ? ', ' : ''}` : ''}
                                            {page ? `Page ${page}` : file ? '' : 'Passage'}
                                        </span>
                                        {meaning && (
                                            <Badge
                                                title='It is about the same thing as your question'
                                                className='bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'>
                                                Meaning
                                            </Badge>
                                        )}
                                        {keyword && (
                                            <Badge
                                                title='It has the words of your question'
                                                className='bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'>
                                                Keyword
                                            </Badge>
                                        )}
                                    </span>
                                    <span className='mt-1 line-clamp-2 break-words italic text-zinc-500 dark:text-zinc-400'>
                                        &ldquo;{text}&hellip;&rdquo;
                                    </span>
                                    <span className='mt-1 flex items-center gap-2'>
                                        Match
                                        <span className='h-1.5 w-20 overflow-hidden rounded-full bg-zinc-300 dark:bg-zinc-700'>
                                            <span className={cn('block h-full rounded-full', STRENGTH[strength].bar)} />
                                        </span>
                                        {STRENGTH[strength].label}
                                    </span>
                                </>
                            )
                            const box = 'block w-full rounded-md bg-white/70 p-2 text-left dark:bg-black/20'

                            return (
                                <li key={i}>
                                    {page ? (
                                        <button
                                            type='button'
                                            title={`Show page ${page}`}
                                            onClick={() =>
                                                showPage({
                                                    page,
                                                    quote: text,
                                                    fileName: file ? nameInQuote(file) : undefined,
                                                })
                                            }
                                            className={cn(box, 'hover:bg-white dark:hover:bg-black/40')}>
                                            {content}
                                        </button>
                                    ) : (
                                        <div className={box}>{content}</div>
                                    )}
                                </li>
                            )
                        })}
                    </ol>
                    {sorted.length > SHOWN_AT_FIRST && (
                        <button
                            type='button'
                            onClick={() => setShowAll(!showAll)}
                            className='font-medium text-blue-600 hover:underline dark:text-blue-400'>
                            {showAll ? 'Show fewer' : `Show all ${sorted.length}`}
                        </button>
                    )}
                </div>
            )}
        </div>
    )
}

export default FoundPassages
