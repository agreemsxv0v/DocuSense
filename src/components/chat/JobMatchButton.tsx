'use client'

import { useState } from 'react'
import { AlertCircle, Briefcase, CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { trpc } from '@/app/_trpc/client'
import { MAX_JOB_LENGTH, MIN_JOB_LENGTH } from '@/config/job-match'
import type { Status } from '@/lib/job-match'
import { Button } from '../ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '../ui/dialog'
import { Textarea } from '../ui/textarea'

const ICONS: Record<Status, { Icon: typeof CheckCircle2; colour: string; label: string }> = {
    met: { Icon: CheckCircle2, colour: 'text-green-600 dark:text-green-400', label: 'In your resume' },
    partial: { Icon: AlertCircle, colour: 'text-amber-600 dark:text-amber-400', label: 'Partly' },
    missing: { Icon: XCircle, colour: 'text-red-600 dark:text-red-400', label: 'Missing' },
}

/** Paste a job description and see how well the resume fits it. */
const JobMatchButton = ({
    fileId,
    className,
    open,
    onOpenChange,
}: {
    fileId: string
    className?: string
    /** opened from somewhere else, such as the menu on a phone: then it has no button of its own */
    open?: boolean
    onOpenChange?: (open: boolean) => void
}) => {
    const [job, setJob] = useState('')
    // a file never changes, so once is enough
    const { data: isResume } = trpc.isResume.useQuery(
        { fileId },
        { staleTime: Infinity, cacheTime: Infinity, refetchOnWindowFocus: false }
    )
    const { mutate: match, data, error, isLoading, reset } = trpc.matchJob.useMutation()
    const length = job.trim().length

    if (!isResume) return null

    return (
        <Dialog {...(open === undefined ? {} : { open, onOpenChange })}>
            {open === undefined ? (
                <DialogTrigger asChild>
                    <button type='button' className={className}>
                        <Briefcase className='h-3.5 w-3.5' />
                        Match a job
                    </button>
                </DialogTrigger>
            ) : null}
            <DialogContent className='max-h-[85dvh] max-w-[calc(100%-2rem)] overflow-y-auto rounded-lg sm:max-w-xl'>
                <DialogHeader>
                    <DialogTitle>How well does this resume match a job?</DialogTitle>
                    <DialogDescription>Paste the job description. The result is not saved.</DialogDescription>
                </DialogHeader>

                {!data ? (
                    <>
                        <Textarea
                            value={job}
                            onChange={(e) => setJob(e.target.value)}
                            rows={6}
                            maxRows={12}
                            maxLength={MAX_JOB_LENGTH}
                            placeholder='Paste the job description here...'
                            className='text-base sm:text-sm'
                        />
                        {error ? <p className='text-sm text-red-600 dark:text-red-400'>{error.message}</p> : null}
                        <Button
                            disabled={isLoading || length < MIN_JOB_LENGTH}
                            onClick={() => match({ fileId, job })}>
                            {isLoading ? <Loader2 className='mr-1.5 h-4 w-4 animate-spin' /> : null}
                            {isLoading ? 'Comparing...' : 'Compare'}
                        </Button>
                        {length > 0 && length < MIN_JOB_LENGTH ? (
                            <p className='text-xs text-zinc-500 dark:text-zinc-400'>Paste the whole description, not only the job title.</p>
                        ) : null}
                    </>
                ) : (
                    <div className='space-y-4 text-sm'>
                        {!data.isResume ? (
                            <p>This file does not look like a resume. Open your resume and try again.</p>
                        ) : (
                            <>
                                <div>
                                    <p className='text-3xl font-bold'>{data.score}%</p>
                                    <p className='text-zinc-500 dark:text-zinc-400'>
                                        match: {data.requirements.filter((r) => r.status === 'met').length} of {data.requirements.length} requirements fully met
                                    </p>
                                    <div className='mt-1 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800'>
                                        <div className='h-full bg-blue-600' style={{ width: `${data.score}%` }} />
                                    </div>
                                </div>
                                <ul className='space-y-2'>
                                    {data.requirements.map((item, i) => {
                                        const { Icon, colour, label } = ICONS[item.status]
                                        return (
                                            <li key={i} className='flex items-start gap-2'>
                                                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${colour}`} aria-label={label} />
                                                <div className='min-w-0 break-words'>
                                                    <p>
                                                        {item.requirement} <span className={`text-xs ${colour}`}>({label})</span>
                                                    </p>
                                                    {item.evidence ? (
                                                        <p className='text-xs italic text-zinc-500 dark:text-zinc-400'>&ldquo;{item.evidence}&rdquo;</p>
                                                    ) : null}
                                                </div>
                                            </li>
                                        )
                                    })}
                                </ul>
                                {data.suggestions.length ? (
                                    <div>
                                        <p className='font-medium'>How to improve it</p>
                                        <ul className='mt-1 list-disc space-y-1 pl-5'>
                                            {data.suggestions.map((suggestion, i) => (
                                                <li key={i}>{suggestion}</li>
                                            ))}
                                        </ul>
                                    </div>
                                ) : null}
                                <p className='text-xs text-zinc-500 dark:text-zinc-400'>
                                    Skills and degrees count for more than general qualities. This is an AI estimate to guide you, not how an employer will score it. Please only add what you have really done.
                                </p>
                            </>
                        )}
                        <Button variant='outline' className='w-full' onClick={() => { reset(); setJob('') }}>
                            Try another job
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    )
}

export default JobMatchButton
