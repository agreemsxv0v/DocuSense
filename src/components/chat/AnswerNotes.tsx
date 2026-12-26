import { AlertTriangle, ChevronDown, FileText } from 'lucide-react'
import { useState } from 'react'
import { formatDuration, parseRetrieval } from '@/lib/retrieval'
import { BACKUP_MODEL, MODELS } from '@/lib/models'
import SourceNote, { type Source } from './SourceNote'
import MethodNote from './MethodNote'

/**
 * Where an answer came from and how it was found, as one line that opens.
 * Anything to be careful about leads the line, so it shows while it is closed.
 */
const AnswerNotes = ({
    source,
    retrieval,
    isMultiFile,
    onAskAgain,
}: {
    source?: Source
    retrieval?: string | null
    isMultiFile?: boolean
    onAskAgain?: () => void
}) => {
    const [isOpen, setIsOpen] = useState(false)

    if (!source && !retrieval) return null

    const method = retrieval ? parseRetrieval(retrieval) : undefined
    const isOutside = Boolean(source && source.from !== 'document')
    const where = isMultiFile ? 'your files' : 'your document'

    const cautions = [
        source?.from === 'general' ? `Not from ${where}` : null,
        source?.from === 'mixed' ? `Partly from outside ${where}` : null,
        method?.partial ? `Partial search: ${method.partial.done} of ${method.partial.total} parts ready` : null,
        method?.cached ? 'Saved answer from before' : null,
        method?.fellBack ? 'Backup model answered' : null,
    ].filter(Boolean)

    const model = method?.model && (method.model === 'backup' ? BACKUP_MODEL : MODELS[method.model])
    const details = [
        source && !isOutside ? `From ${where}` : null,
        method && !method.partial ? (method.parts ? `searched ${method.parts} ${method.parts === 1 ? 'part' : 'parts'}` : 'read in full') : null,
        method?.ms != null ? formatDuration(method.ms) : null,
        model ? `${model.label} (${model.name})` : null,
    ].filter(Boolean)

    const Icon = cautions.length ? AlertTriangle : FileText

    return (
        <>
            <button
                type='button'
                onClick={() => setIsOpen((open) => !open)}
                aria-expanded={isOpen}
                className='mt-2 flex w-full items-center gap-1.5 border-t border-zinc-300 pt-1.5 text-left text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400'>
                <Icon className={`h-3.5 w-3.5 shrink-0 ${cautions.length ? 'text-amber-700 dark:text-amber-400' : ''}`} />
                <span className='truncate'>
                    {cautions.length ? (
                        <span className='text-amber-700 dark:text-amber-400'>{cautions.join(' · ')}</span>
                    ) : null}
                    {cautions.length && details.length ? ' · ' : null}
                    {details.join(' · ')}
                </span>
                <ChevronDown className={`ml-auto h-3.5 w-3.5 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen ? (
                <>
                    {/* the line already says when it is from the document */}
                    {source && isOutside ? <SourceNote {...source} isMultiFile={isMultiFile} bare /> : null}
                    {retrieval ? <MethodNote retrieval={retrieval} isMultiFile={isMultiFile} onAskAgain={onAskAgain} /> : null}
                </>
            ) : null}
        </>
    )
}

export default AnswerNotes
