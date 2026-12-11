'use client'

import { useState } from 'react'
import { ExternalLink, Gauge, Loader2 } from 'lucide-react'
import { trpc } from '@/app/_trpc/client'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'

const COMMAND = '/usage'

const Usage = () => {
    // asked for afresh each time it is opened
    const { data, isError } = trpc.getUsage.useQuery(undefined, { cacheTime: 0 })

    if (isError) return <p className='text-sm text-red-600'>Could not load the usage. Please try again.</p>
    if (!data) return <Loader2 aria-label='loading' className='mx-auto h-6 w-6 animate-spin text-blue-600' />

    const resets = new Date(data.resetsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

    return (
        <div className='flex flex-col gap-4'>
            {data.models.map(({ label, name, count, limit, isUsedUp }) => {
                const share = isUsedUp ? 100 : limit ? Math.min(100, Math.round((count / limit) * 100)) : null
                return (
                    <div key={label}>
                        <div className='flex flex-wrap items-baseline justify-between gap-x-3 text-sm'>
                            <span className='font-medium'>
                                {label} <span className='font-normal text-zinc-500'>({name})</span>
                            </span>
                            <span className={cn(isUsedUp && 'font-medium text-red-600 dark:text-red-400')}>
                                {isUsedUp
                                    ? 'Used up for today'
                                    : limit
                                        ? `${count} of ${limit} requests`
                                        : `${count} ${count === 1 ? 'request' : 'requests'}`}
                            </span>
                        </div>
                        {share !== null && (
                            <div className='mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800'>
                                <div
                                    className={cn('h-full rounded-full', share >= 80 ? 'bg-red-500' : 'bg-blue-600')}
                                    style={{ width: `${share}%` }}
                                />
                            </div>
                        )}
                    </div>
                )
            })}
            {data.other > 0 && (
                <p className='text-sm'>Other work, such as suggested questions: {data.other}</p>
            )}
            <p className='text-xs text-zinc-500'>
                Starts again at {resets}. Counted by DocuSense, so Google&apos;s own figure may be a little different.
            </p>
            <a
                href='https://ai.dev/rate-limit'
                target='_blank'
                rel='noopener noreferrer'
                className='flex w-fit items-center gap-1 text-xs text-blue-600 underline dark:text-blue-400'>
                See it on Google
                <ExternalLink className='h-3 w-3' />
            </a>
        </div>
    )
}

/** Typing /usage in a question box shows how much of the free limit has been used. */
export const useUsageCommand = (text: string, clear: () => void) => {
    const [isOpen, setIsOpen] = useState(false)
    const typed = text.trim().toLowerCase()

    const show = () => {
        clear()
        setIsOpen(true)
    }

    return {
        /** true when the text was the command, so there is no question to send */
        run: () => {
            if (typed !== COMMAND) return false
            show()
            return true
        },
        /** offered as soon as "/" is typed */
        hint: typed && COMMAND.startsWith(typed) ? (
            <button
                type='button'
                onClick={show}
                className='mb-2 flex w-fit items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-left text-sm shadow-sm hover:border-blue-500 dark:border-zinc-700 dark:bg-zinc-900'>
                <Gauge className='h-4 w-4 text-blue-600' />
                <span className='font-medium'>{COMMAND}</span>
                <span className='text-zinc-500'>See today&apos;s usage</span>
            </button>
        ) : null,
        dialog: (
            <Dialog open={isOpen} onOpenChange={setIsOpen}>
                <DialogContent className='max-w-[calc(100vw-2rem)] rounded-lg sm:max-w-md'>
                    <DialogTitle>Today&apos;s usage</DialogTitle>
                    <DialogDescription>Requests sent to Gemini&apos;s free plan.</DialogDescription>
                    <Usage />
                </DialogContent>
            </Dialog>
        ),
    }
}
