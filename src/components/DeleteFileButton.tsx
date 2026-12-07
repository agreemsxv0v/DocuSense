'use client'

import { trpc } from '@/app/_trpc/client'
import { Loader2, Trash } from 'lucide-react'
import { useState } from 'react'
import { Button } from './ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from './ui/dialog'
import { useToast } from './ui/use-toast'

/** Trash button that asks before deleting a file. */
interface DeleteFileButtonProps {
    id: string
    name: string
    /** how many several-file chats include this file */
    chats: number
    onDeleted: () => void
}

const DeleteFileButton = ({ id, name, chats, onDeleted }: DeleteFileButtonProps) => {
    const [isOpen, setIsOpen] = useState(false)
    const utils = trpc.useUtils()
    const { toast } = useToast()

    const { mutate: deleteFile, isLoading } = trpc.deleteFile.useMutation({
        onSuccess: () => {
            setIsOpen(false)
            onDeleted()
            utils.getUserFiles.invalidate()
            utils.getChats.invalidate()
        },
        onError: () => {
            toast({
                title: 'Could not delete the file',
                description: 'Please try again.',
                variant: 'destructive',
            })
        },
    })

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button size='sm' className='w-full' variant='destructive' aria-label={`delete ${name}`}>
                    <Trash className='h-4 w-4' />
                </Button>
            </DialogTrigger>
            <DialogContent className='max-w-[calc(100%-2rem)] rounded-lg sm:max-w-md'>
                <DialogHeader>
                    <DialogTitle>Delete this file?</DialogTitle>
                    <DialogDescription>
                        {/* a long file name may break anywhere, the sentence only between words */}
                        <span className='break-all'>&quot;{name}&quot;</span> and its chat will be permanently deleted.
                        {chats > 0
                            ? ' Chats with several files keep their other files, and earlier answers there may still mention this one.'
                            : null}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter className='gap-2 sm:gap-0'>
                    <Button variant='outline' onClick={() => setIsOpen(false)}>
                        Cancel
                    </Button>
                    <Button variant='destructive' disabled={isLoading} onClick={() => deleteFile({ id })}>
                        {isLoading ? <Loader2 className='mr-1.5 h-4 w-4 animate-spin' /> : null}
                        Delete
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

export default DeleteFileButton
