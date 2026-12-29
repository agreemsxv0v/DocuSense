"use client"

import { trpc } from "@/app/_trpc/client"
import UploadButton from "./UploadButton"
import DeleteFileButton from "./DeleteFileButton"
import FileIcon from "./FileIcon"
import SavedChats from "./SavedChats"
import SelectionBar from "./SelectionBar"
import { MAX_CHAT_FILES } from "@/config/chat"
import { Button } from "./ui/button"
import { useState } from "react"
import {
    AlertCircle,
    Ghost,
    Loader2,
    MessageSquare,
    Plus,
} from "lucide-react"
import Skeleton from 'react-loading-skeleton'
import Link from "next/link"
import { format } from 'date-fns'
import { fileState } from '@/lib/file-state'
import Search from "./Search"
import { useRouter, useSearchParams } from 'next/navigation'
import FileTypeFilter from "./FileTypeFilter"
import { fileKind, isFileKind, type FileKind } from "@/lib/documents"

const Dashboard = () => {

    const router = useRouter()
    const searchParams = useSearchParams();
    const query = searchParams.get('search') ?? '';
    // one kind of file only, kept in the address so it stays on coming back
    const type = searchParams.get('type')
    const kind = isFileKind(type) ? type : null
    const showKind = (next: FileKind | null) => {
        const params = new URLSearchParams(searchParams.toString())
        if (next) params.set('type', next)
        else params.delete('type')
        const rest = params.toString()
        // replace: going back leaves the dashboard, rather than stepping through the filters
        router.replace(`/dashboard${rest ? `?${rest}` : ''}`, { scroll: false })
    }

    const { data: files, isLoading, isError, refetch } = trpc.getUserFiles.useQuery({ query }, {
        // keep checking while a file is still being processed
        refetchInterval: (files) =>
            files?.some((f) => f.uploadStatus === 'PROCESSING') ? 3000 : false,
    })

    // files ticked for a chat about several of them
    const [selected, setSelected] = useState<{ id: string; name: string }[]>([])
    const isSelected = (id: string) => selected.some((file) => file.id === id)
    const toggle = (file: { id: string; name: string }) =>
        setSelected((current) =>
            current.some((f) => f.id === file.id)
                ? current.filter((f) => f.id !== file.id)
                : [...current, { id: file.id, name: file.name }]
        )

    const counts: Partial<Record<FileKind, number>> = {}
    for (const file of files ?? []) counts[fileKind(file.name)] = (counts[fileKind(file.name)] ?? 0) + 1
    // offered once there is more than one kind to tell apart
    const hasFilter = Object.keys(counts).length > 1 || kind !== null
    const shown = kind ? (files ?? []).filter((file) => fileKind(file.name) === kind) : files

    return (
        <main className='mx-auto max-w-7xl px-4 pb-8 md:p-10'>
            <div className='mt-8 flex flex-col items-start justify-between gap-4 border-b border-gray-200 dark:border-zinc-800 pb-5 sm:flex-row sm:items-center'>
                <h1 className='font-bold text-3xl sm:text-4xl lg:text-5xl text-gray-900 dark:text-zinc-100'>
                    My Files
                </h1>
                <Search search={query} />
                <UploadButton />
            </div>

            <SelectionBar selected={selected} onClear={() => setSelected([])} />
            <SavedChats />

            {hasFilter && files ? (
                <FileTypeFilter counts={counts} total={files.length} active={kind} onChange={showKind} />
            ) : null}

            {/* display all user files */}
            {shown && shown.length !== 0 ? (
                <ul className='mt-8 grid grid-cols-1 gap-6 divide-y divide-zinc-200 dark:divide-zinc-800 md:grid-cols-2 lg:grid-cols-3'>
                    {[...shown]
                        .sort(
                            (a, b) =>
                                new Date(b.createdAt).getTime() -
                                new Date(a.createdAt).getTime()
                        )
                        .map((file) => (
                            <li
                                key={file.id}
                                className='col-span-1 divide-y divide-gray-200 dark:divide-zinc-800 rounded-lg bg-white dark:bg-zinc-900 shadow transition hover:shadow-lg'>
                                <div className='flex items-start'>
                                <Link
                                    href={`/dashboard/${file.id}`}
                                    className='flex min-w-0 flex-1 flex-col gap-2'>
                                    <div className='pt-6 px-6 flex w-full items-center justify-between space-x-6'>
                                        <FileIcon name={file.name} />
                                        <div className='flex-1 truncate'>
                                            <div className='flex items-center space-x-3'>
                                                <h3 className='truncate text-lg font-medium text-zinc-900 dark:text-zinc-100'>
                                                    {file.name}
                                                </h3>
                                            </div>
                                            {file.uploadStatus === 'FAILED' ? (
                                                // wraps, so the whole reason can be read without the tooltip
                                                <p
                                                    title={file.failureReason ?? undefined}
                                                    className='flex items-start gap-1 whitespace-normal break-words text-xs leading-4 text-red-600 dark:text-red-400'>
                                                    <AlertCircle className='mt-px h-3.5 w-3.5 shrink-0' />
                                                    <span className='min-w-0'>
                                                        <span className='font-semibold'>Failed.</span>{' '}
                                                        {file.failureReason ?? 'Upload it again to see why.'}
                                                    </span>
                                                </p>
                                            ) : file.uploadStatus === 'PROCESSING' ? (
                                                <p className='flex items-center gap-1 text-xs leading-4 text-blue-600 dark:text-blue-400'>
                                                    <Loader2 className='h-3.5 w-3.5 shrink-0 animate-spin' />
                                                    Processing...
                                                </p>
                                            ) : fileState(file) === 'partial' ? (
                                                // wraps, as the name above is cut short, and the status must be readable in full
                                                <p className='flex items-start gap-1 whitespace-normal text-xs leading-4 text-amber-700 dark:text-amber-400'>
                                                    <AlertCircle className='mt-px h-3.5 w-3.5 shrink-0' />
                                                    <span>Still being prepared for search. You can ask now.</span>
                                                </p>
                                            ) : null}
                                        </div>
                                    </div>
                                </Link>
                                {file.uploadStatus === 'SUCCESS' ? (
                                    <label
                                        title='Select to chat with several files'
                                        className='cursor-pointer p-3'>
                                        <input
                                            type='checkbox'
                                            aria-label={`select ${file.name}`}
                                            className='h-4 w-4 cursor-pointer accent-blue-600'
                                            checked={isSelected(file.id)}
                                            disabled={!isSelected(file.id) && selected.length >= MAX_CHAT_FILES}
                                            onChange={() => toggle(file)}
                                        />
                                    </label>
                                ) : null}
                                </div>

                                <div className='px-6 mt-4 grid grid-cols-3 place-items-center py-2 gap-6 text-xs text-zinc-500 dark:text-zinc-400'>
                                    <div className='flex items-center gap-2'>
                                        <Plus className='h-4 w-4' />
                                        {format(
                                            new Date(file.createdAt),
                                            'MMM yyyy'
                                        )}
                                    </div>

                                    <div className='flex items-center gap-2' title='Messages in this chat'>
                                        <MessageSquare className='h-4 w-4' />
                                        {file._count.messages}
                                    </div>

                                    <DeleteFileButton
                                        id={file.id}
                                        name={file.name}
                                        chats={file._count.chats}
                                        onDeleted={() => setSelected((current) => current.filter((f) => f.id !== file.id))}
                                    />
                                </div>
                            </li>
                        ))}
                </ul>
            ) : files && files.length && kind ? (
                // the files are there, just none of this kind
                <div className='mt-16 flex flex-col items-center gap-3 text-center'>
                    <p className='text-zinc-600 dark:text-zinc-400'>No files of this kind{query ? ' match your search' : ''}.</p>
                    <Button variant='outline' onClick={() => showKind(null)}>Show all files</Button>
                </div>
            ) : isLoading ? (
                <Skeleton height={100} className='my-2' count={3} />
            ) : isError ? (
                <div className='mt-16 flex flex-col items-center gap-2 text-center'>
                    <AlertCircle className='h-8 w-8 text-red-500' />
                    <h3 className='font-semibold text-xl'>Couldn&apos;t load your files</h3>
                    <p>They are safe. Check your connection and try again.</p>
                    <Button variant='outline' onClick={() => refetch()}>Try again</Button>
                </div>
            ) : (
                <div className='mt-16 flex flex-col items-center gap-2'>
                    <Ghost className='h-8 w-8 text-zinc-800 dark:text-zinc-200' />
                    <h3 className='font-semibold text-xl'>
                        Pretty empty around here
                    </h3>
                    <p>Let&apos;s upload your first file.</p>
                </div>
            )}
        </main>
    )
}
export default Dashboard