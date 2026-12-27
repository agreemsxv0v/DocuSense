'use client'

import { trpc } from '@/app/_trpc/client'
import { useUploadThing } from '@/lib/uploadthing'
import { checkPhoto, photoErrorMessage, pickUpload, PHOTO_TYPES } from '@/lib/photo'
import { shrinkPhoto } from '@/lib/shrink-photo'
import { UploadProblem, uploadFile } from '@/lib/upload-file'
import { Camera } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef } from 'react'
import { DropdownMenuItem } from './ui/dropdown-menu'
import { useToast } from './ui/use-toast'

/** Menu entry that lets the user pick their own profile picture. */
const ChangePhotoItem = () => {
    const router = useRouter()
    const utils = trpc.useUtils()
    const { toast } = useToast()
    // from the pick until the upload has finished, so a second pick does not race the first
    const isBusy = useRef(false)

    // why UploadThing refused the photo, shown only if R2 cannot take it instead
    const uploadThingError = useRef<string>()
    const { startUpload } = useUploadThing('avatarUploader', {
        onUploadError: (error) => {
            uploadThingError.current = error.message
        },
    })

    const fail = (description: string) =>
        toast({ title: 'Could not change the photo', description, variant: 'destructive' })

    const upload = async (file: File) => {
        const problem = checkPhoto(file)
        if (problem) return fail(problem)

        isBusy.current = true
        toast({ title: 'Uploading photo...' })
        try {
            const chosen = pickUpload(file, await shrinkPhoto(file))
            if (!chosen) {
                isBusy.current = false
                return fail('This photo could not be read. Try a different one, or save it as JPEG or PNG first.')
            }
            uploadThingError.current = undefined
            await uploadFile({
                kind: 'photos',
                file: chosen,
                viaUploadThing: async (photo) => (await startUpload([photo]))?.[0]?.key,
                uploadThingError: () => uploadThingError.current,
            })
            isBusy.current = false
            toast({ title: 'Photo updated' })
            router.refresh() // the picture in the top bar
            utils.getProfile.invalidate() // and in the chat
        } catch (error) {
            isBusy.current = false
            // R2's own words are already plain; UploadThing's are put plainly
            fail(error instanceof UploadProblem && !error.fromUploadThing
                ? error.message
                : photoErrorMessage(error instanceof Error ? error.message : undefined))
        }
    }

    const pickPhoto = () => {
        if (isBusy.current) {
            toast({ title: 'Still uploading your last photo', description: 'Wait a moment, then try again.' })
            return
        }
        // not part of the menu, which closes while the file window is open
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = PHOTO_TYPES.join(',')
        input.onchange = () => {
            const file = input.files?.[0]
            if (file) void upload(file)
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
