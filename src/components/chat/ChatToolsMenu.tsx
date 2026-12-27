'use client'

import { useState } from 'react'
import { Briefcase, Eraser, MoreHorizontal } from 'lucide-react'
import { trpc } from '@/app/_trpc/client'
import type { ChatTarget } from '@/types/chat'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import ClearChatButton from './ClearChatButton'
import JobMatchButton from './JobMatchButton'
import { DeleteFileChatDialog, FileChatItems, type FileChats } from './FileChats'
import { DropdownMenuSeparator } from '../ui/dropdown-menu'

/** The chat's tools behind one "more" button, for a phone or tablet. */
const ChatToolsMenu = ({ target, canClear, fileChats }: { target: ChatTarget; canClear: boolean; fileChats?: FileChats | null }) => {
    const fileId = 'fileId' in target ? target.fileId : undefined
    // a resume is a single file; asked once, as the button on a computer does
    const { data: isResume } = trpc.isResume.useQuery(
        { fileId: fileId ?? '' },
        { enabled: Boolean(fileId), staleTime: Infinity, cacheTime: Infinity, refetchOnWindowFocus: false }
    )
    const [dialog, setDialog] = useState<'job' | 'clear' | 'deleteChat' | null>(null)
    const canMatch = Boolean(fileId && isResume)

    if (!canMatch && !canClear && !fileChats && !dialog) return null

    return (
        <>
            {/* not modal, so a dialog opened from it gets the focus and taps */}
            <DropdownMenu modal={false}>
                <DropdownMenuTrigger
                    aria-label='More actions'
                    title='More actions'
                    className='flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 focus-visible:outline-blue-500 dark:text-zinc-300 dark:hover:bg-zinc-800'>
                    <MoreHorizontal className='h-5 w-5' />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end' className='min-w-[13rem]'>
                    {fileChats ? (
                        <>
                            <FileChatItems chats={fileChats} onDelete={() => setDialog('deleteChat')} />
                            {canMatch || canClear ? <DropdownMenuSeparator /> : null}
                        </>
                    ) : null}
                    {canMatch ? (
                        <DropdownMenuItem className='py-3 sm:py-2.5' onSelect={() => setDialog('job')}>
                            <Briefcase className='mr-2 h-4 w-4' />
                            Match a job
                        </DropdownMenuItem>
                    ) : null}
                    {canClear ? (
                        <DropdownMenuItem
                            className='py-3 sm:py-2.5 text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400'
                            onSelect={() => setDialog('clear')}>
                            <Eraser className='mr-2 h-4 w-4' />
                            Clear chat
                        </DropdownMenuItem>
                    ) : null}
                </DropdownMenuContent>
            </DropdownMenu>

            {canMatch && fileId ? (
                <JobMatchButton fileId={fileId} open={dialog === 'job'} onOpenChange={(open) => setDialog(open ? 'job' : null)} />
            ) : null}
            <ClearChatButton target={target} open={dialog === 'clear'} onOpenChange={(open) => setDialog(open ? 'clear' : null)} />
            {fileChats ? (
                <DeleteFileChatDialog chats={fileChats} open={dialog === 'deleteChat'} onOpenChange={(open) => setDialog(open ? 'deleteChat' : null)} />
            ) : null}
        </>
    )
}

export default ChatToolsMenu
