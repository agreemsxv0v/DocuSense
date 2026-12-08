"use client"

import { useState } from "react";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { Button } from "./ui/button";

import Dropzone from 'react-dropzone'
import { Cloud, File } from "lucide-react";
import { Progress } from "./ui/progress";
import StepList from "./StepList";
import { useUploadThing } from "@/lib/uploadthing";
import { FILE_ACCEPT, getExtension } from "@/lib/documents";
import { useToast } from "./ui/use-toast";
import { trpc } from "@/app/_trpc/client";
import { useRouter } from "next/navigation";

const UploadDropzone = ({ isSubscribed }: { isSubscribed: boolean }) => {

    const router = useRouter()

    const [isUploading, setIsUploading] = useState<boolean>(false)
    const [uploadProgress, setUploadProgress] = useState<number>(0)
    const [isSaved, setIsSaved] = useState<boolean>(false)

    const { toast } = useToast()


    const maxSizeMB = isSubscribed ? 16 : 4

    const showError = (title: string, description: string) =>
        toast({ title, description, variant: 'destructive' })

    const { startUpload } = useUploadThing(
        isSubscribed ? "proPlanUploader" : "freePlanUploader",
        {
            onUploadError: (error) => {
                showError('Upload failed', error.message)
            },
        }
    )

    const { mutate: startPolling } = trpc.getFile.useMutation({
        onSuccess: (file) => {
            setIsSaved(true)
            router.push(`/dashboard/${file.id}`)
        },
        onError: () => {
            setIsUploading(false)
            showError(
                'File not found after upload',
                'Refresh the dashboard to check whether it was saved.'
            )
        },
        // the file record appears shortly after the upload finishes
        retry: 60,
        retryDelay: 500
    })

    const startSimulatedProgress = () => {
        setUploadProgress(0)

        const interval = setInterval(() => {
            setUploadProgress((prevProgress) => {
                if (prevProgress >= 90) {
                    clearInterval(interval)
                    return prevProgress
                }
                return prevProgress + 5
            })
        }, 500)

        return interval
    }

    return (
        <Dropzone
            multiple={false}
            // the label below already opens the file picker; opening it a second time
            // from the dropzone breaks choosing a file on iPhone
            noClick
            accept={FILE_ACCEPT}
            validator={(file) =>
                // while dragging, the browser does not reveal the name yet
                file.name && !getExtension(file.name)
                    ? { code: 'file-invalid-type', message: 'Unsupported file type' }
                    : null
            }
            maxSize={maxSizeMB * 1024 * 1024}
            disabled={isUploading}
            onDrop={async (acceptedFiles, rejectedFiles) => {
                const rejected = rejectedFiles[0]
                if (rejected) {
                    const code = rejected.errors[0]?.code
                    if (code === 'too-many-files') {
                        return showError('Too many files', 'Upload one file at a time.')
                    }
                    if (code === 'file-invalid-type') {
                        return showError(
                            'Unsupported file type',
                            `${rejected.file.name} can't be uploaded. Use PDF, DOCX, TXT, CSV or XLSX.`
                        )
                    }
                    if (code === 'file-too-large') {
                        const sizeMB = (rejected.file.size / (1024 * 1024)).toFixed(1)
                        return showError(
                            'File too large',
                            `This file is ${sizeMB} MB. Your plan allows up to ${maxSizeMB} MB.`
                        )
                    }
                    return showError(
                        'File not accepted',
                        rejected.errors[0]?.message ?? 'Please choose another file.'
                    )
                }

                if (!acceptedFiles.length) return

                setIsUploading(true)
                setIsSaved(false)
                const progressInterval = startSimulatedProgress()

                // handle file uploading; failures are reported by onUploadError
                const res = await startUpload(acceptedFiles)
                const key = res?.[0]?.key

                clearInterval(progressInterval)

                if (!key) {
                    setIsUploading(false)
                    return
                }

                setUploadProgress(100)
                startPolling({ key })
            }}>
            {({ getRootProps, getInputProps, acceptedFiles }) => (
                <div
                    {...getRootProps()}
                    className='border h-64 m-4 border-dashed border-gray-300 dark:border-zinc-700 rounded-lg'>
                    <div className='flex items-center justify-center h-full w-full'>
                        <label
                            htmlFor='dropzone-file'
                            className='flex flex-col items-center justify-center w-full h-full rounded-lg cursor-pointer bg-gray-50 dark:bg-zinc-950 hover:bg-gray-100 dark:hover:bg-zinc-800'>
                            <div className='flex flex-col items-center justify-center pt-5 pb-6'>
                                <Cloud className='h-6 w-6 text-zinc-500 dark:text-zinc-400 mb-2' />
                                <p className='mb-2 text-sm text-zinc-700 dark:text-zinc-300'>
                                    <span className='font-semibold'>
                                        Click to upload
                                    </span>{' '}
                                    or drag and drop
                                </p>
                                <p className='text-xs text-zinc-500 dark:text-zinc-400'>
                                    PDF, DOCX, TXT, CSV or XLSX (up to {maxSizeMB} MB)
                                </p>
                            </div>


                            {acceptedFiles && acceptedFiles[0] ? (
                                <div className='max-w-xs bg-white dark:bg-zinc-900 flex items-center rounded-md overflow-hidden outline outline-[1px] outline-zinc-200 dark:outline-zinc-700 divide-x divide-zinc-200 dark:divide-zinc-800'>
                                    <div className='px-3 py-2 h-full grid place-items-center'>
                                        <File className='h-4 w-4 text-blue-500' />
                                    </div>
                                    <div className='px-3 py-2 h-full text-sm truncate'>
                                        {acceptedFiles[0].name}
                                    </div>
                                </div>
                            ) : null}

                            {isUploading ? (
                                <div className='w-full mt-4 max-w-xs mx-auto flex flex-col items-center gap-2'>
                                    <Progress indicatorColor={uploadProgress === 100 ? 'bg-green-500' : ''}
                                        value={uploadProgress}
                                        className='h-1 w-full bg-zinc-200 dark:bg-zinc-800'
                                    />
                                    <StepList
                                        steps={['Uploading file', 'Saving it', 'Opening it']}
                                        current={isSaved ? 2 : uploadProgress === 100 ? 1 : 0}
                                    />
                                </div>
                            ) : null}
                            <input {...getInputProps()} type="file" id="dropzone-file" className="hidden" />
                        </label>
                    </div>
                </div>
            )}
        </Dropzone>
    )
}

const UploadButton = ({ isSubscribed }: { isSubscribed: boolean }) => {
    const [isOpen, setIsOpen] = useState<boolean>(false)

    return (
        <Dialog open={isOpen} onOpenChange={(v) => {
            if (!v) {
                setIsOpen(v)
            }
        }}>
            <DialogTrigger
                onClick={() => setIsOpen(true)}
                asChild>
                <Button>Upload file</Button>
            </DialogTrigger>
            <DialogContent>
                <UploadDropzone isSubscribed={isSubscribed} />
            </DialogContent>
        </Dialog>
    )
}

export default UploadButton