import { BookOpen, Cpu, ScanSearch, Timer, Zap } from 'lucide-react'
import { BACKUP_MODEL, MODELS } from '@/lib/models'
import { formatDuration, parseRetrieval } from '@/lib/retrieval'
import FoundPassages from './FoundPassages'

/** Says whether the answer read everything or searched for parts (RAG). */
const MethodNote = ({
    retrieval,
    isMultiFile,
    onAskAgain,
}: {
    retrieval: string
    isMultiFile?: boolean
    /** works out a new answer in place of a saved one */
    onAskAgain?: () => void
}) => {
    const { parts, ms, found, cached, model, fellBack, partial } = parseRetrieval(retrieval)
    const Icon = parts ? ScanSearch : BookOpen
    const answeredBy = model && (model === 'backup' ? BACKUP_MODEL : MODELS[model])

    return (
        <>
        {cached && (
            <p className='mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-amber-700 dark:text-amber-400'>
                <span className='flex items-center gap-1.5 font-medium'>
                    <Zap className='h-3.5 w-3.5 shrink-0' />
                    Instant answer, saved from when you asked before
                </span>
                {onAskAgain && (
                    <button type='button' onClick={onAskAgain} className='font-medium text-blue-600 underline dark:text-blue-400'>
                        Ask again
                    </button>
                )}
            </p>
        )}
        <p className='mt-1 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400'>
            <Icon className={`h-3.5 w-3.5 shrink-0 ${parts ? 'text-blue-500' : ''}`} />
            {partial
                ? `Partial search: only ${partial.done} of ${partial.total} parts of the file were ready, so this may miss something`
                : parts
                ? `RAG: searched and read ${parts} matching ${parts === 1 ? 'part' : 'parts'}`
                : isMultiFile
                  ? 'Read all of the files'
                  : 'Read the whole document'}
            {ms !== null && (
                <span className='ml-1 flex items-center gap-1'>
                    <Timer className='h-3.5 w-3.5 shrink-0' />
                    Answered in {formatDuration(ms)}
                </span>
            )}
        </p>
        {answeredBy && (
            <p className='mt-1 flex items-start gap-1.5 text-xs text-zinc-500 dark:text-zinc-400'>
                <Cpu className='mt-px h-3.5 w-3.5 shrink-0' />
                <span>
                    {fellBack ? 'Your chosen model was not available, so ' : 'Answered by '}
                    {answeredBy.label} ({answeredBy.name}){fellBack ? ' answered' : ''}
                </span>
            </p>
        )}
        {found.length > 0 && <FoundPassages found={found} />}
        </>
    )
}

export default MethodNote
