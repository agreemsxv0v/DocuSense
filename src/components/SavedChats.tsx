'use client'

import { trpc } from '@/app/_trpc/client'
import { MessagesSquare, Trash } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Button } from './ui/button'
import { useToast } from './ui/use-toast'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from './ui/dialog'

/** The user's chats that cover several files. */
const SavedChats = () => {
    const utils = trpc.useUtils()
    const { toast } = useToast()
    const { data: chats } = trpc.getChats.useQuery()
    const [deletingId, setDeletingId] = useState<string | null>(null)

    const { mutate: deleteChat, isLoading } = trpc.deleteChat.useMutation({
        onSuccess: () => {
            setDeletingId(null)
            utils.getChats.invalidate()
            utils.getUserFiles.invalidate()
        },
        onError: () => {
            toast({ title: 'Could not delete the chat', description: 'Please try again.', variant: 'destructive' })
        },
    })

    if (!chats?.length) return null

    return (
        <section className='mt-6'>
            <h2 className='mb-2 text-sm font-semibold text-zinc-500 dark:text-zinc-400'>
                Chats with several files
            </h2>
            <ul className='grid grid-cols-1 gap-2 md:grid-cols-2'>
                {chats.map((chat) => (
                    <li
                        key={chat.id}
                        className='flex items-center gap-1 rounded-lg bg-white pr-2 shadow dark:bg-zinc-900'>
                        <Link href={`/dashboard/chat/${chat.id}`} className='flex min-w-0 flex-1 items-center gap-3 p-3'>
                            <MessagesSquare className='h-5 w-5 shrink-0 text-blue-500' />
                            <span className='min-w-0'>
                                <span className='block truncate text-sm font-medium'>
                                    {chat.files.map((file) => file.name).join(', ')}
                                </span>
                                <span className='block text-xs text-zinc-500 dark:text-zinc-400'>
                                    {chat.files.length} {chat.files.length === 1 ? 'file' : 'files'} · {chat._count.messages} messages
                                </span>
                            </span>
                        </Link>
                        <Button
                            variant='ghost'
                            size='sm'
                            aria-label='delete chat'
                            onClick={() => setDeletingId(chat.id)}>
                            <Trash className='h-4 w-4' />
                        </Button>
                    </li>
                ))}
            </ul>

            <Dialog open={deletingId !== null} onOpenChange={(open) => !open && setDeletingId(null)}>
                <DialogContent className='max-w-[calc(100%-2rem)] rounded-lg sm:max-w-md'>
                    <DialogHeader>
                        <DialogTitle>Delete this chat?</DialogTitle>
                        <DialogDescription>
                            Its messages will be permanently deleted. Your files are kept.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className='gap-2 sm:gap-0'>
                        <Button variant='outline' onClick={() => setDeletingId(null)}>
                            Cancel
                        </Button>
                        <Button
                            variant='destructive'
                            disabled={isLoading}
                            onClick={() => deletingId && deleteChat({ id: deletingId })}>
                            Delete
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    )
}

export default SavedChats
