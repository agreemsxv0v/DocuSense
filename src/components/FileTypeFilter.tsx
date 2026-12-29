'use client'

import { FILE_KINDS, type FileKind } from '@/lib/documents'
import { cn } from '@/lib/utils'

type Props = {
    /** how many files of each kind there are */
    counts: Partial<Record<FileKind, number>>
    total: number
    /** the kind shown, or null for all */
    active: FileKind | null
    onChange: (kind: FileKind | null) => void
}

/** Chips to show one kind of file only: PDFs, pictures and so on. Only kinds the user has are offered. */
const FileTypeFilter = ({ counts, total, active, onChange }: Props) => {
    const chips = [
        { kind: null, label: 'All', count: total },
        ...FILE_KINDS.filter((k) => counts[k.kind] || k.kind === active).map((k) => ({ kind: k.kind, label: k.label, count: counts[k.kind] ?? 0 })),
    ]

    return (
        // scrolls sideways on a narrow phone instead of wrapping onto many lines
        <div role='group' aria-label='Show files of one kind' className='-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0'>
            {chips.map((chip) => {
                const isActive = chip.kind === active
                return (
                    <button
                        key={chip.label}
                        type='button'
                        aria-pressed={isActive}
                        onClick={() => onChange(chip.kind)}
                        className={cn(
                            'flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:h-9',
                            isActive
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                        )}>
                        {chip.label}
                        <span className={cn('text-xs', isActive ? 'text-blue-100' : 'text-zinc-500 dark:text-zinc-400')}>{chip.count}</span>
                    </button>
                )
            })}
        </div>
    )
}

export default FileTypeFilter
