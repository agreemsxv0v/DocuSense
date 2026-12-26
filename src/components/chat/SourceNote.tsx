import { ExternalLink, FileText, Globe } from 'lucide-react'
import { removeCitations } from '@/lib/citations'

export type Source = {
    from: 'document' | 'mixed' | 'general'
    /** what to search for to check an answer from outside the document */
    search?: string
}

// the model starts each answer with a line such as [[SOURCE: general | palindrome number]],
// though sometimes it writes a sentence first
const TAG = /(?<=^|\n)[ \t]*\[\[SOURCE:\s*(document|mixed|general)\s*(?:\|([^\]\n]*))?\]\]\s*/i

/** Separates the source line from the answer itself. */
export const splitSource = (raw: string): { text: string; source?: Source } => {
    // also hides them in answers saved earlier
    const answer = removeCitations(raw)
    const match = answer.match(TAG)

    if (!match) {
        // hide a source line that is still arriving
        const isPartial = /^\s*\[(\[[^\]\n]*\]?)?$/.test(answer)
        // or one the model wrote in some other form
        return { text: isPartial ? '' : answer.replace(/(?<=^|\n)[ \t]*\[\[SOURCE:[^\]\n]*\]\]\s*/i, '') }
    }

    return {
        text: (answer.slice(0, match.index) + answer.slice(match.index! + match[0].length)).replace(/^\s+/, ''),
        source: {
            from: match[1]!.toLowerCase() as Source['from'],
            search: match[2]?.trim() || undefined,
        },
    }
}

const LABELS: Record<Source['from'], string> = {
    document: 'From your document',
    mixed: 'Partly from outside your document',
    general: 'Not from your document (AI general knowledge)',
}

const SourceNote = ({ from, search, isMultiFile, bare }: Source & { isMultiFile?: boolean; bare?: boolean }) => {
    const isOutside = from !== 'document'
    const Icon = isOutside ? Globe : FileText

    return (
        <div
            className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${bare ? 'mt-1' : 'mt-2 border-t border-zinc-300 pt-1.5 dark:border-zinc-700'} ${isOutside ? 'text-amber-700 dark:text-amber-400' : 'text-zinc-500 dark:text-zinc-400'}`}>
            <span className='flex items-center gap-1.5'>
                <Icon className='h-3.5 w-3.5 shrink-0' />
                {isMultiFile ? LABELS[from].replace('your document', 'your files') : LABELS[from]}
            </span>
            {isOutside && search ? (
                <a
                    href={`https://www.google.com/search?q=${encodeURIComponent(search)}`}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='flex items-center gap-1 underline'>
                    Check on the web
                    <ExternalLink className='h-3 w-3' />
                </a>
            ) : null}
        </div>
    )
}

export default SourceNote
