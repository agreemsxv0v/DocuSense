import { BookOpen, ScanSearch, Timer } from 'lucide-react'
import { formatDuration, parseRetrieval } from '@/lib/retrieval'
import FoundPassages from './FoundPassages'

/** Says whether the answer read everything or searched for parts (RAG). */
const MethodNote = ({ retrieval, isMultiFile }: { retrieval: string; isMultiFile?: boolean }) => {
    const { parts, ms, found } = parseRetrieval(retrieval)
    const Icon = parts ? ScanSearch : BookOpen

    return (
        <>
        <p className='mt-1 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400'>
            <Icon className={`h-3.5 w-3.5 shrink-0 ${parts ? 'text-blue-500' : ''}`} />
            {parts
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
        {found.length > 0 && <FoundPassages found={found} />}
        </>
    )
}

export default MethodNote
