'use client'

import { Loader2, MessageSquarePlus } from 'lucide-react'
import { format } from 'date-fns'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'
import type { Duplicate } from './useFileUpload'

/** Says the chosen file is one the user already has, and lets them open it or start another chat about it. */
const DuplicateFileDialog = ({
    duplicate,
    isStartingChat,
    openExisting,
    startNewChat,
    dismiss,
}: {
    duplicate: Duplicate | null
    isStartingChat: boolean
    openExisting: () => void
    startNewChat: () => void
    dismiss: () => void
}) => {
    // a new chat needs the file read; until then only the one being prepared can be opened
    const isReady = duplicate?.uploadStatus === 'SUCCESS'

    return (
        <Dialog open={duplicate !== null} onOpenChange={(open) => !open && dismiss()}>
            <DialogContent className='max-w-[calc(100%-2rem)] rounded-lg sm:max-w-md'>
                <DialogHeader>
                    <DialogTitle>You already have this file</DialogTitle>
                    <DialogDescription>
                        {duplicate ? (
                            <>
                                It is the same as <span className='font-medium text-zinc-900 dark:text-zinc-100'>{duplicate.name}</span>,
                                uploaded {format(new Date(duplicate.createdAt), 'd MMM yyyy')}, so it was not uploaded again.
                                {isReady ? ' Open its chat, or start a new one about it.' : ' It is still being prepared: open it to follow along.'}
                            </>
                        ) : null}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter className='gap-2 sm:gap-0'>
                    {isReady ? (
                        <Button variant='outline' disabled={isStartingChat} onClick={startNewChat}>
                            {isStartingChat ? <Loader2 className='mr-1.5 h-4 w-4 animate-spin' /> : <MessageSquarePlus className='mr-1.5 h-4 w-4' />}
                            Start a new chat
                        </Button>
                    ) : null}
                    <Button disabled={isStartingChat} onClick={openExisting}>
                        Open it
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

export default DuplicateFileDialog
