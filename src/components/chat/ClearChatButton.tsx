'use client'

import { useState } from 'react'
import { Eraser, Loader2 } from 'lucide-react'
import { trpc } from '@/app/_trpc/client'
import type { ChatTarget } from '@/types/chat'
import { cn } from '@/lib/utils'
import { Button } from '../ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '../ui/dialog'
import { useToast } from '../ui/use-toast'

type Props = {
    target: ChatTarget
    className?: string
    /** opened from somewhere else, such as the menu on a phone: then it has no button of its own */
    open?: boolean
    onOpenChange?: (open: boolean) => void
}

/** Removes the conversation, after asking. The document stays. */
const ClearChatButton = ({ target, className, open, onOpenChange }: Props) => {
    const [ownOpen, setOwnOpen] = useState(false)
    const isControlled = open !== undefined
    const isOpen = isControlled ? open : ownOpen
    const setIsOpen = (next: boolean) => (isControlled ? onOpenChange?.(next) : setOwnOpen(next))
    const utils = trpc.useUtils()
    const { toast } = useToast()

    const { mutate: clear, isLoading } = trpc.clearMessages.useMutation({
        onSuccess: async () => {
            setIsOpen(false)
            // the dashboard shows how many messages each file has
            utils.getUserFiles.invalidate()
            await utils.getFileMessages.reset()
        },
        onError: () => {
            toast({
                title: 'Could not clear the chat',
                description: 'Please try again.',
                variant: 'destructive',
            })
        },
    })

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            {isControlled ? null : (
                <DialogTrigger asChild>
                    <button type='button' className={cn(className, 'hover:text-red-600 dark:hover:text-red-400')}>
                        <Eraser className='h-3.5 w-3.5' />
                        Clear chat
                    </button>
                </DialogTrigger>
            )}
            <DialogContent className='max-w-[calc(100%-2rem)] rounded-lg sm:max-w-md'>
                <DialogHeader>
                    <DialogTitle>Clear this chat?</DialogTitle>
                    <DialogDescription>
                        All questions and answers here will be permanently deleted. Your {'chatId' in target ? 'files stay' : 'document stays'}.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter className='gap-2 sm:gap-0'>
                    <Button variant='outline' onClick={() => setIsOpen(false)}>
                        Cancel
                    </Button>
                    <Button variant='destructive' disabled={isLoading} onClick={() => clear(target)}>
                        {isLoading ? <Loader2 className='mr-1.5 h-4 w-4 animate-spin' /> : null}
                        Clear chat
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

export default ClearChatButton
