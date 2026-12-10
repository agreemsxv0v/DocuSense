'use client'

import { FileText } from 'lucide-react'
import { CSSProperties, useState } from 'react'

import { getExtension } from '@/lib/documents'
import DocumentViewer from './DocumentViewer'
import PdfRenderer from './PdfRenderer'

/** One tab for each file of a chat, showing the chosen document. */
const FileTabs = ({ files }: { files: { id: string; name: string }[] }) => {
    const [activeId, setActiveId] = useState(files[0]?.id)
    const file = files.find((f) => f.id === activeId) ?? files[0]
    if (!file) return null

    const extension = getExtension(file.name) ?? 'pdf'
    // through this site, which is quicker on some networks than the storage itself
    const fileUrl = `/api/file/${file.id}`

    return (
        // the viewers shrink by the height of the tab row
        <div style={{ '--tabs': '2.75rem' } as CSSProperties}>
            <div className='mb-2 flex h-9 gap-1 overflow-x-auto'>
                {files.map((f) => (
                    <button
                        key={f.id}
                        type='button'
                        title={f.name}
                        aria-pressed={f.id === file.id}
                        onClick={() => setActiveId(f.id)}
                        className={`flex max-w-[14rem] shrink-0 items-center gap-1.5 rounded-md px-3 text-xs font-semibold ${
                            f.id === file.id
                                ? 'bg-blue-600 text-white'
                                : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                        }`}>
                        <FileText className='h-3.5 w-3.5 shrink-0' />
                        <span className='truncate'>{f.name}</span>
                    </button>
                ))}
            </div>

            {/* the key makes each file start fresh: page 1, first sheet */}
            {extension === 'pdf' ? (
                <PdfRenderer key={file.id} url={fileUrl} />
            ) : (
                <DocumentViewer key={file.id} url={fileUrl} extension={extension} />
            )}
        </div>
    )
}

export default FileTabs
