'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Download, FileText, Loader2, Sheet } from 'lucide-react'
import { fileNameFor, formatSize, type ExportFile } from '@/lib/export'
import { saveFile } from '@/lib/save-file'

// building a file bigger than this just to show its size would make the page stutter,
// so its size appears once it is downloaded
const SIZE_UP_FRONT = 200_000

const KINDS = {
    pdf: { label: 'PDF', description: 'PDF document', extension: 'pdf', type: 'application/pdf' },
    word: {
        label: 'Word document',
        description: 'Word document',
        extension: 'docx',
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
    csv: { label: 'CSV', description: 'CSV spreadsheet', extension: 'csv', type: 'text/csv;charset=utf-8' },
}

/** Download button for a file the user asked for, showing how big it is. */
const ExportButton = ({ file, source, isMultiFile }: { file: ExportFile; source?: string; isMultiFile?: boolean }) => {
    const [isWorking, setIsWorking] = useState(false)
    const [failed, setFailed] = useState(false)
    const { kind } = file
    const { label, description, extension, type } = KINDS[kind]
    const Icon = kind === 'csv' ? Sheet : FileText
    const [size, setSize] = useState<number | null>(null)
    // built once, for both showing the size and downloading
    const built = useRef<{ from: string; content: BlobPart }>()
    const { title, body, isComplete } = file

    const build = useCallback(async () => {
        const from = [kind, title, body, source].join('\n')
        if (built.current?.from !== from) {
            let content: BlobPart
            if (kind === 'pdf') {
                // loaded now, as most chats never need it
                const { makePdf } = await import('@/lib/make-pdf')
                content = await makePdf({ title, markdown: body, source })
            } else if (kind === 'word') {
                const { makeDocx } = await import('@/lib/make-docx')
                content = await makeDocx({ title, markdown: body, source })
            } else {
                // the byte order mark makes Excel read accents correctly
                content = '\uFEFF' + body + '\n'
            }
            built.current = { from, content }
        }
        const { content } = built.current
        setSize(new Blob([content]).size)
        return content
    }, [kind, title, body, source])

    useEffect(() => {
        if (!isComplete || body.length > SIZE_UP_FRONT) return
        // without a size the button still works, and says so if the file cannot be made
        build().catch((error) => console.error('Could not make the file', error))
    }, [isComplete, body, build])

    if (!file.isComplete) {
        return (
            <div className='mt-2 flex items-center gap-2 rounded-md border border-zinc-300 bg-white/60 px-3 py-2 text-sm text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900/60 dark:text-zinc-300'>
                <Loader2 className='h-4 w-4 animate-spin' />
                Preparing your {label}...
            </div>
        )
    }

    const download = async () => {
        setIsWorking(true)
        setFailed(false)
        try {
            const name = fileNameFor(file.title)
            const content = await build()
            await saveFile(content, type, `${name}.${extension}`)
        } catch (error) {
            console.error('Could not make the file', error)
            setFailed(true)
        } finally {
            setIsWorking(false)
        }
    }

    return (
        <div className='mt-2'>
            <button
                type='button'
                onClick={download}
                disabled={isWorking}
                className='flex w-full max-w-sm items-center gap-3 rounded-md border border-zinc-300 bg-white px-3 py-2 text-left text-sm transition hover:bg-zinc-50 disabled:opacity-70 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800'>
                <Icon className='h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400' />
                <span className='min-w-0 flex-1'>
                    <span className='block truncate font-medium'>{file.title}</span>
                    <span className='block text-xs text-zinc-500 dark:text-zinc-400'>
                        {description}
                        {size !== null && ` · ${formatSize(size)}`}
                    </span>
                </span>
                {isWorking ? <Loader2 className='h-4 w-4 animate-spin' /> : <Download className='h-4 w-4' />}
            </button>
            {file.unverified.length ? (
                <p className='mt-1 flex max-w-sm items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400'>
                    <AlertTriangle className='mt-0.5 h-3.5 w-3.5 shrink-0' />
                    <span className='min-w-0 break-words'>
                        Not found in {isMultiFile ? 'your files' : 'your document'}, so check before you use this file:{' '}
                        <span className='font-medium'>{file.unverified.join(', ')}</span>. A figure that was
                        calculated can appear here too.
                    </span>
                </p>
            ) : null}
            {failed ? (
                <p className='mt-1 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400'>
                    <AlertTriangle className='h-3.5 w-3.5' /> The file could not be made. Please try again.
                </p>
            ) : null}
        </div>
    )
}

export default ExportButton
