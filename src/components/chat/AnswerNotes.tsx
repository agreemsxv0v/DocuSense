import { ChevronDown, FileText } from 'lucide-react'
import { useState } from 'react'
import { formatDuration, parseRetrieval } from '@/lib/retrieval'
import { BACKUP_MODEL, MODELS } from '@/lib/models'
import SourceNote, { type Source } from './SourceNote'
import MethodNote from './MethodNote'

/**
 * Where an answer came from and how it was found, as one line that opens.
 * Anything to be careful about is always shown in full.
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
    const method = retrieval ? parseRetrieval(retrieval) : undefined

    const needsCare = (source && source.from !== 'document') ||
        Boolean(method && (method.partial || method.cached || method.fellBack))

    const notes = (
        <>
            {source ? <SourceNote {...source} isMultiFile={isMultiFile} /> : null}
            {retrieval ? <MethodNote retrieval={retrieval} isMultiFile={isMultiFile} onAskAgain={onAskAgain} /> : null}
        </>
    )

    if (!source && !retrieval) return null
    if (needsCare) return notes

    const model = method?.model && (method.model === 'backup' ? BACKUP_MODEL : MODELS[method.model])
    const summary = [
        source ? (isMultiFile ? 'From your files' : 'From your document') : null,
        method ? (method.parts ? `searched ${method.parts} ${method.parts === 1 ? 'part' : 'parts'}` : 'read in full') : null,
        method?.ms != null ? formatDuration(method.ms) : null,
        model ? `${model.label} (${model.name})` : null,
    ].filter(Boolean).join(' · ')

    return (
        <>
            <button
                type='button'
                onClick={() => setIsOpen((open) => !open)}
                aria-expanded={isOpen}
                className='mt-2 flex w-full items-center gap-1.5 border-t border-zinc-300 pt-1.5 text-left text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400'>
                <FileText className='h-3.5 w-3.5 shrink-0' />
                <span className='truncate'>{summary}</span>
                <ChevronDown className={`ml-auto h-3.5 w-3.5 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {/* the line already says it is from the document */}
            {isOpen && retrieval ? <MethodNote retrieval={retrieval} isMultiFile={isMultiFile} onAskAgain={onAskAgain} /> : null}
        </>
    )
}

export default AnswerNotes
