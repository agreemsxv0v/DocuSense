"use client"

import { useState } from "react";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { Button } from "./ui/button";

import Dropzone from 'react-dropzone'
import { Cloud, File } from "lucide-react";
import { Progress } from "./ui/progress";
import StepList from "./StepList";
import { FILE_ACCEPT } from "@/lib/documents";
import { useFileUpload } from "./useFileUpload";
import { batchText } from "@/lib/upload-batch";
import { MAX_FILES_AT_ONCE } from "@/config/chat";
import DuplicateFileDialog from "./DuplicateFileDialog";
import { useRouter } from "next/navigation";

const UploadDropzone = () => {

    const router = useRouter()

    const { takeFiles, batch, isUploading, progress, step, maxSizeMB, dropzoneOptions, duplicateChoice } =
        useFileUpload(
            (file) => router.push(`/dashboard/${file.id}`),
            (chat) => router.push(`/dashboard/chat/${chat.id}`),
        )

    return (
        <>
        {/* outside the drop area, whose keys would otherwise open the file window */}
        <DuplicateFileDialog {...duplicateChoice} />
        <Dropzone
            {...dropzoneOptions}
            // the label below already opens the file picker; opening it a second time
            // from the dropzone breaks choosing a file on iPhone
            noClick
            accept={FILE_ACCEPT}
            onDrop={takeFiles}>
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
                                    PDF, DOCX, TXT, CSV, XLSX or a picture (up to {maxSizeMB} MB)
                                </p>
                                <p className='mt-1 text-xs text-zinc-500 dark:text-zinc-400'>
                                    Choose up to {MAX_FILES_AT_ONCE} to chat about them together
                                </p>
                            </div>


                            {acceptedFiles && acceptedFiles[0] ? (
                                <div className='max-w-xs bg-white dark:bg-zinc-900 flex items-center rounded-md overflow-hidden outline outline-[1px] outline-zinc-200 dark:outline-zinc-700 divide-x divide-zinc-200 dark:divide-zinc-800'>
                                    <div className='px-3 py-2 h-full grid place-items-center'>
                                        <File className='h-4 w-4 text-blue-500' />
                                    </div>
                                    <div className='px-3 py-2 h-full text-sm truncate'>
                                        {acceptedFiles.length > 1 ? `${acceptedFiles.length} files` : acceptedFiles[0].name}
                                    </div>
                                </div>
                            ) : null}

                            {isUploading ? (
                                <div className='w-full mt-4 max-w-xs mx-auto flex flex-col items-center gap-2'>
                                    <Progress indicatorColor={progress === 100 ? 'bg-green-500' : ''}
                                        value={progress}
                                        className='h-1 w-full bg-zinc-200 dark:bg-zinc-800'
                                    />
                                    {batch ? (
                                        <p role='status' className='text-sm text-zinc-600 dark:text-zinc-400'>{batchText(batch)}</p>
                                    ) : (
                                        <StepList
                                            steps={['Uploading file', 'Saving it', 'Opening it']}
                                            current={step}
                                        />
                                    )}
                                </div>
                            ) : null}
                            <input {...getInputProps()} type="file" id="dropzone-file" className="hidden" />
                        </label>
                    </div>
                </div>
            )}
        </Dropzone>
        </>
    )
}

const UploadButton = () => {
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
                <UploadDropzone />
            </DialogContent>
        </Dialog>
    )
}

export default UploadButton