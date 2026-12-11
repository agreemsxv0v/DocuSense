'use client'

import { useState } from 'react'
import type { FileRejection } from 'react-dropzone'
import { trpc } from '@/app/_trpc/client'
import { getExtension } from '@/lib/documents'
import { useUploadThing } from '@/lib/uploadthing'
import { useToast } from './ui/use-toast'

/**
 * Uploading one file, for the dashboard and the new chat page alike.
 * `onUploaded` runs once the file is saved.
 */
export const useFileUpload = (isSubscribed: boolean, onUploaded: (file: { id: string }) => void) => {
    const [isUploading, setIsUploading] = useState(false)
    const [progress, setProgress] = useState(0)
    const [isSaved, setIsSaved] = useState(false)

    const { toast } = useToast()
    const maxSizeMB = isSubscribed ? 16 : 4

    const showError = (title: string, description: string) =>
        toast({ title, description, variant: 'destructive' })

    const { startUpload } = useUploadThing(isSubscribed ? 'proPlanUploader' : 'freePlanUploader', {
        onUploadError: (error) => {
            showError('Upload failed', error.message)
        },
    })

    const { mutate: startPolling } = trpc.getFile.useMutation({
        onSuccess: (file) => {
            setIsSaved(true)
            onUploaded(file)
        },
        onError: () => {
            setIsUploading(false)
            showError('File not found after upload', 'Refresh the dashboard to check whether it was saved.')
        },
        // the file record appears shortly after the upload finishes
        retry: 60,
        retryDelay: 500,
    })

    const startSimulatedProgress = () => {
        setProgress(0)
        const interval = setInterval(() => {
            setProgress((previous) => {
                if (previous >= 90) {
                    clearInterval(interval)
                    return previous
                }
                return previous + 5
            })
        }, 500)
        return interval
    }

    /** Says why a file cannot be used. */
    const explainRejection = ({ file, errors }: FileRejection) => {
        const code = errors[0]?.code
        if (code === 'too-many-files') {
            return showError('Too many files', 'Upload one file at a time.')
        }
        if (code === 'file-invalid-type') {
            return showError(
                'Unsupported file type',
                `${file.name} can't be uploaded. Use PDF, DOCX, TXT, CSV or XLSX.`
            )
        }
        if (code === 'file-too-large') {
            const sizeMB = (file.size / (1024 * 1024)).toFixed(1)
            return showError('File too large', `This file is ${sizeMB} MB. Your plan allows up to ${maxSizeMB} MB.`)
        }
        return showError('File not accepted', errors[0]?.message ?? 'Please choose another file.')
    }

    const upload = async (file: File) => {
        setIsUploading(true)
        setIsSaved(false)
        const interval = startSimulatedProgress()

        // failures are reported by onUploadError
        const res = await startUpload([file])
        const key = res?.[0]?.key

        clearInterval(interval)
        if (!key) return setIsUploading(false)

        setProgress(100)
        startPolling({ key })
    }

    /** forgets the last upload, for choosing another file */
    const reset = () => {
        setIsUploading(false)
        setIsSaved(false)
        setProgress(0)
    }

    return {
        upload,
        reset,
        explainRejection,
        isUploading,
        progress,
        /** which of "Uploading file", "Saving it", "Opening it" is happening */
        step: isSaved ? 2 : progress === 100 ? 1 : 0,
        maxSizeMB,
        /** for react-dropzone */
        dropzoneOptions: {
            multiple: false,
            maxSize: maxSizeMB * 1024 * 1024,
            disabled: isUploading,
            validator: (file: File) =>
                // while dragging, the browser does not reveal the name yet
                file.name && !getExtension(file.name)
                    ? { code: 'file-invalid-type', message: 'Unsupported file type' }
                    : null,
        },
    }
}
