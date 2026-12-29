'use client'

import { useRef, useState } from 'react'
import type { FileRejection } from 'react-dropzone'
import { trpc } from '@/app/_trpc/client'
import { MAX_UPLOAD_MB } from '@/config/limits'
import { getExtension, SUPPORTED_TYPES_TEXT } from '@/lib/documents'
import { useUploadThing } from '@/lib/uploadthing'
import { UploadProblem, uploadFile } from '@/lib/upload-file'
import { hashFile } from '@/lib/content-hash'
import { useToast } from './ui/use-toast'

/** A file of the user's with the same bytes as the one chosen, which was then not uploaded. */
export type Duplicate = { id: string; name: string; createdAt: string | Date; uploadStatus: string }

/**
 * Uploading one file, for the dashboard and the new chat page alike.
 * `onUploaded` runs once the file is saved, or when the user opens the same file they already
 * had; `onNewChat` when they start another chat about it instead.
 */
export const useFileUpload = (
    onUploaded: (file: { id: string }) => void,
    onNewChat: (chat: { id: string }) => void,
) => {
    const [isUploading, setIsUploading] = useState(false)
    const [progress, setProgress] = useState(0)
    const [isSaved, setIsSaved] = useState(false)
    // the chosen file is already there: the user picks what to do instead of uploading it again
    const [duplicate, setDuplicate] = useState<Duplicate | null>(null)

    const { toast } = useToast()
    const maxSizeMB = MAX_UPLOAD_MB

    const showError = (title: string, description: string) =>
        toast({ title, description, variant: 'destructive' })

    // why UploadThing refused the last file, shown only if R2 cannot take it instead
    const uploadThingError = useRef<string>()
    const { startUpload } = useUploadThing('documentUploader', {
        onUploadError: (error) => {
            uploadThingError.current = error.message
        },
    })

    const { mutateAsync: findDuplicate } = trpc.findDuplicate.useMutation()
    const { mutate: createFileChat, isLoading: isStartingChat } = trpc.createFileChat.useMutation({
        onSuccess: (chat) => {
            setDuplicate(null)
            setIsSaved(true)
            onNewChat(chat)
        },
        onError: (error) => showError('Could not start a new chat', error.message),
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
                `${file.name} can't be uploaded. Use ${SUPPORTED_TYPES_TEXT}.`
            )
        }
        if (code === 'file-too-large') {
            const sizeMB = (file.size / (1024 * 1024)).toFixed(1)
            return showError('File too large', `This file is ${sizeMB} MB. The limit is ${maxSizeMB} MB.`)
        }
        return showError('File not accepted', errors[0]?.message ?? 'Please choose another file.')
    }

    const upload = async (file: File) => {
        setIsUploading(true)
        setIsSaved(false)
        setDuplicate(null)

        // the same bytes already uploaded: nothing is sent, read or stored again
        const hash = await hashFile(file)
        const existing = hash ? await findDuplicate({ hash }).catch(() => null) : null
        if (existing) {
            setIsUploading(false)
            setDuplicate(existing)
            return
        }

        const interval = startSimulatedProgress()

        uploadThingError.current = undefined
        let key: string | undefined
        try {
            key = await uploadFile({
                kind: 'docs',
                file,
                viaUploadThing: async (chosen) => (await startUpload([chosen]))?.[0]?.key,
                uploadThingError: () => uploadThingError.current,
            })
        } catch (error) {
            showError('Upload failed', error instanceof UploadProblem ? error.message : 'Something went wrong. Please try again.')
        }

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
        setDuplicate(null)
    }

    /** what the user chose when the file was already there */
    const duplicateChoice = {
        duplicate,
        isStartingChat,
        openExisting: () => {
            if (!duplicate) return
            setDuplicate(null)
            setIsSaved(true)
            onUploaded({ id: duplicate.id })
        },
        startNewChat: () => duplicate && createFileChat({ fileId: duplicate.id }),
        dismiss: () => setDuplicate(null),
    }

    return {
        upload,
        reset,
        duplicateChoice,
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
