'use client'

import { trpc } from '@/app/_trpc/client'
import { Loader2, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { Button } from './ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from './ui/dialog'
import { DropdownMenuItem } from './ui/dropdown-menu'
import { useToast } from './ui/use-toast'

const AskToRemove = createContext<() => void>(() => {})

/**
 * Holds the question "Remove your photo?" outside the menu, which closes, and so
 * would take the question with it, as soon as an entry is chosen.
 */
export const RemovePhotoProvider = ({ children }: { children: ReactNode }) => {
    const [isOpen, setIsOpen] = useState(false)
    const router = useRouter()
    const utils = trpc.useUtils()
    const { toast } = useToast()

    const { mutate: remove, isLoading } = trpc.removePhoto.useMutation({
        onSuccess: () => {
            setIsOpen(false)
            toast({ title: 'Photo removed' })
            router.refresh() // the picture in the top bar
            utils.getProfile.invalidate() // and in the chat
        },
        onError: () => {
            toast({
                title: 'Could not remove the photo',
                description: 'Please try again.',
                variant: 'destructive',
            })
        },
    })

    return (
        <AskToRemove.Provider value={() => setIsOpen(true)}>
            {children}
            <Dialog open={isOpen} onOpenChange={setIsOpen}>
                <DialogContent className='max-w-[calc(100%-2rem)] rounded-lg sm:max-w-md'>
                    <DialogHeader>
                        <DialogTitle>Remove your photo?</DialogTitle>
                        <DialogDescription>
                            Your profile will show the first letter of your email instead. You can add a photo again at any time.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className='gap-2 sm:gap-0'>
                        <Button variant='outline' onClick={() => setIsOpen(false)}>
                            Cancel
                        </Button>
                        <Button variant='destructive' disabled={isLoading} onClick={() => remove()}>
                            {isLoading ? <Loader2 className='mr-1.5 h-4 w-4 animate-spin' /> : null}
                            Remove photo
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </AskToRemove.Provider>
    )
}

/** Menu entry that takes the profile picture away, after asking. */
const RemovePhotoItem = () => {
    const ask = useContext(AskToRemove)
    return (
        <DropdownMenuItem className='cursor-pointer' onSelect={ask}>
            Remove photo
            <Trash2 className='ml-1.5 h-4 w-4' />
        </DropdownMenuItem>
    )
}

export default RemovePhotoItem
