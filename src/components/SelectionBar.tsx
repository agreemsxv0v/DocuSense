'use client'

import { trpc } from '@/app/_trpc/client'
import { MAX_CHAT_FILES, MIN_CHAT_FILES } from '@/config/chat'
import { Loader2, MessagesSquare } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Button } from './ui/button'
import { useToast } from './ui/use-toast'

interface SelectionBarProps {
    selected: { id: string; name: string }[]
    onClear: () => void
}

/** A hint at first; once a file is ticked, starts a chat about the ticked files. */
const SelectionBar = ({ selected, onClear }: SelectionBarProps) => {
    const router = useRouter()
    const { toast } = useToast()

    const { mutate: createChat, isLoading } = trpc.createChat.useMutation({
        onSuccess: (chat) => router.push(`/dashboard/chat/${chat.id}`),
        onError: () => {
            toast({
                title: 'Could not start the chat',
                description: 'Refresh the page and select the files again.',
                variant: 'destructive',
            })
        },
    })

    if (!selected.length) {
        return (
            <p className='mt-4 flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400'>
                <MessagesSquare className='h-4 w-4 shrink-0 text-blue-500' />
                Tip: tick {MIN_CHAT_FILES} to {MAX_CHAT_FILES} files to chat with them together.
            </p>
        )
    }

    return (
        <div className='sticky top-16 z-20 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-500/50 bg-blue-50 px-4 py-3 dark:bg-blue-950'>
            <p className='min-w-0 text-sm'>
                <span className='font-semibold'>
                    {selected.length} of {MAX_CHAT_FILES} selected
                </span>
                <span className='ml-2 break-all text-zinc-500 dark:text-zinc-400'>
                    {selected.map((file) => file.name).join(', ')}
                </span>
            </p>
            <div className='flex gap-2'>
                <Button variant='ghost' size='sm' onClick={onClear}>
                    Clear
                </Button>
                <Button
                    size='sm'
                    disabled={selected.length < MIN_CHAT_FILES || isLoading}
                    onClick={() => createChat({ fileIds: selected.map((file) => file.id) })}>
                    {isLoading ? (
                        <Loader2 className='mr-1.5 h-4 w-4 animate-spin' />
                    ) : (
                        <MessagesSquare className='mr-1.5 h-4 w-4' />
                    )}
                    {selected.length < MIN_CHAT_FILES ? 'Select one more' : 'Chat with selected'}
                </Button>
            </div>
        </div>
    )
}

export default SelectionBar
