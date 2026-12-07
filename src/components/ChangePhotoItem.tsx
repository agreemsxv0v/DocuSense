'use client'

import { trpc } from '@/app/_trpc/client'
import { useUploadThing } from '@/lib/uploadthing'
import { Camera } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { DropdownMenuItem } from './ui/dropdown-menu'
import { useToast } from './ui/use-toast'

/** Menu entry that lets the user pick their own profile picture. */
const ChangePhotoItem = () => {
    const router = useRouter()
    const utils = trpc.useUtils()
    const { toast } = useToast()

    const { startUpload } = useUploadThing('avatarUploader', {
        onClientUploadComplete: () => {
            toast({ title: 'Photo updated' })
            router.refresh() // the picture in the top bar
            utils.getProfile.invalidate() // and in the chat
        },
        onUploadError: (error) => {
            toast({
                title: 'Could not change the photo',
                description: error.message,
                variant: 'destructive',
            })
        },
    })

    const pickPhoto = () => {
        // not part of the menu, which closes while the file window is open
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = 'image/png,image/jpeg,image/webp,image/gif'
        input.onchange = () => {
            const file = input.files?.[0]
            if (!file) return

            if (file.size > 2 * 1024 * 1024) {
                toast({
                    title: 'Photo is too large',
                    description: 'Choose an image under 2MB.',
                    variant: 'destructive',
                })
                return
            }

            toast({ title: 'Uploading photo...' })
            startUpload([file])
        }
        input.click()
    }

    return (
        <DropdownMenuItem className='cursor-pointer' onSelect={pickPhoto}>
            Change photo
            <Camera className='ml-1.5 h-4 w-4' />
        </DropdownMenuItem>
    )
}

export default ChangePhotoItem
