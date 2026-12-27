'use client'

import { Check, ChevronDown, Loader2, MessageSquarePlus, MessagesSquare, Trash } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { trpc } from '@/app/_trpc/client'
import type { ChatTarget } from '@/types/chat'
import { Button } from '../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { useToast } from '../ui/use-toast'

/**
 * The chats about one file: its own, numbered 1, then any started later. Nothing for a chat
 * about several files, which has none to switch to.
 */
export const useFileChats = (target: ChatTarget) => {
    const router = useRouter()
    const utils = trpc.useUtils()
    const { toast } = useToast()
    const { data } = trpc.getFileChats.useQuery(target)
    const current = 'chatId' in target ? target.chatId : null

    const { mutate: create, isLoading: isCreating } = trpc.createFileChat.useMutation({
        onSuccess: (chat) => {
            utils.getFileChats.invalidate()
            router.push(`/dashboard/chat/${chat.id}`)
        },
        onError: (error) => toast({ title: 'Could not start a new chat', description: error.message, variant: 'destructive' }),
    })

    const { mutate: remove, isLoading: isDeleting } = trpc.deleteChat.useMutation({
        onSuccess: () => {
            utils.getFileChats.invalidate()
            // back to the file's own chat, which is never deleted this way; replace, not push,
            // so going Back does not open the chat that was just deleted
            if (data) router.replace(`/dashboard/${data.fileId}`)
        },
        onError: () => toast({ title: 'Could not delete the chat', description: 'Please try again.', variant: 'destructive' }),
    })

    if (!data) return null

    const chats = data.chats.map((chat, i) => ({
        ...chat,
        label: `Chat ${i + 1}`,
        href: chat.chatId ? `/dashboard/chat/${chat.chatId}` : `/dashboard/${data.fileId}`,
        isCurrent: chat.chatId === current,
    }))

    return {
        chats,
        currentLabel: chats.find((chat) => chat.isCurrent)?.label ?? 'Chat 1',
        canStart: data.isReady,
        startNewChat: () => create({ fileId: data.fileId }),
        isCreating,
        /** only a chat started later can be deleted here; the file's own one goes with the file */
        deleteCurrent: current ? () => remove({ id: current }) : null,
        isDeleting,
        open: (href: string) => router.push(href),
    }
}

export type FileChats = NonNullable<ReturnType<typeof useFileChats>>

/** Asks before deleting a chat started later about a file. */
export const DeleteFileChatDialog = ({
    chats,
    open,
    onOpenChange,
}: {
    chats: FileChats
    open: boolean
    onOpenChange: (open: boolean) => void
}) => (
    <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className='max-w-[calc(100%-2rem)] rounded-lg sm:max-w-md'>
            <DialogHeader>
                <DialogTitle>Delete {chats.currentLabel}?</DialogTitle>
                <DialogDescription>
                    Its questions and answers will be permanently deleted. The file and its other chats stay.
                </DialogDescription>
            </DialogHeader>
            <DialogFooter className='gap-2 sm:gap-0'>
                <Button variant='outline' onClick={() => onOpenChange(false)}>
                    Cancel
                </Button>
                <Button variant='destructive' disabled={chats.isDeleting} onClick={() => chats.deleteCurrent?.()}>
                    {chats.isDeleting ? <Loader2 className='mr-1.5 h-4 w-4 animate-spin' /> : null}
                    Delete chat
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
)

/** The menu items for the chats of a file, shared by the switcher and the phone's menu. */
export const FileChatItems = ({ chats, onDelete }: { chats: FileChats; onDelete: () => void }) => (
    <>
        {chats.chats.map((chat) => (
            <DropdownMenuItem key={chat.href} className='py-3 sm:py-2.5' onSelect={() => !chat.isCurrent && chats.open(chat.href)}>
                <MessagesSquare className='mr-2 h-4 w-4 shrink-0' />
                <span className='flex-1'>{chat.label}</span>
                <span className='ml-3 text-xs text-zinc-500 dark:text-zinc-400'>{chat.messages}</span>
                {chat.isCurrent ? <Check className='ml-2 h-4 w-4 text-blue-500' /> : <span className='ml-2 w-4' />}
            </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className='py-3 sm:py-2.5' disabled={!chats.canStart || chats.isCreating} onSelect={chats.startNewChat}>
            {chats.isCreating ? <Loader2 className='mr-2 h-4 w-4 animate-spin' /> : <MessageSquarePlus className='mr-2 h-4 w-4' />}
            New chat
        </DropdownMenuItem>
        {chats.deleteCurrent ? (
            <DropdownMenuItem
                className='py-3 sm:py-2.5 text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400'
                onSelect={onDelete}>
                <Trash className='mr-2 h-4 w-4' />
                Delete this chat
            </DropdownMenuItem>
        ) : null}
    </>
)

/** On a computer: which chat about the file this is, to switch, start another or delete this one. */
const FileChatsSwitcher = ({ chats, className }: { chats: FileChats; className?: string }) => {
    const [isDeleting, setIsDeleting] = useState(false)
    return (
        <>
            {/* not modal, so the dialog opened from it gets the focus and clicks */}
            <DropdownMenu modal={false}>
                <DropdownMenuTrigger className={className} aria-label={`${chats.currentLabel}: switch or start a chat about this file`}>
                    <MessagesSquare className='h-3.5 w-3.5' />
                    {chats.currentLabel}
                    <ChevronDown className='h-3.5 w-3.5' />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='start' className='min-w-[13rem]'>
                    <FileChatItems chats={chats} onDelete={() => setIsDeleting(true)} />
                </DropdownMenuContent>
            </DropdownMenu>
            <DeleteFileChatDialog chats={chats} open={isDeleting} onOpenChange={setIsDeleting} />
        </>
    )
}

export default FileChatsSwitcher
