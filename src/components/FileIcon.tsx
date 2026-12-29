import { File, FileImage, FileSpreadsheet, FileText, LucideIcon } from 'lucide-react'

import { FileExtension, getExtension } from '@/lib/documents'

const PICTURE = 'bg-purple-500/10 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400'

const STYLES: Record<FileExtension, { icon: LucideIcon; colour: string }> = {
    pdf: { icon: FileText, colour: 'bg-red-500/10 dark:bg-red-500/20 text-red-600 dark:text-red-400' },
    docx: { icon: FileText, colour: 'bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400' },
    xlsx: { icon: FileSpreadsheet, colour: 'bg-green-500/10 dark:bg-green-500/20 text-green-600 dark:text-green-400' },
    csv: { icon: FileSpreadsheet, colour: 'bg-teal-500/10 dark:bg-teal-500/20 text-teal-600 dark:text-teal-400' },
    txt: { icon: File, colour: 'bg-zinc-500/10 dark:bg-zinc-500/20 text-zinc-600 dark:text-zinc-300' },
    jpg: { icon: FileImage, colour: PICTURE },
    jpeg: { icon: FileImage, colour: PICTURE },
    png: { icon: FileImage, colour: PICTURE },
    webp: { icon: FileImage, colour: PICTURE },
}

/** A square showing what kind of file this is. */
const FileIcon = ({ name }: { name: string }) => {
    const extension = getExtension(name) ?? 'pdf'
    const { icon: Icon, colour } = STYLES[extension]

    return (
        <span
            aria-hidden='true'
            className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg ${colour}`}>
            <Icon className='h-5 w-5' />
            <span className='text-[9px] font-bold uppercase leading-none'>{extension}</span>
        </span>
    )
}

export default FileIcon
