'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Dropzone from 'react-dropzone'
import { ArrowUp, CheckCircle2, Loader2, Mic, Plus, X } from 'lucide-react'
import { FILE_ACCEPT } from '@/lib/documents'
import { returnToChatAfterSignIn, saveQuestion } from '@/lib/pending-question'
import { cn } from '@/lib/utils'
import ModelPicker from './chat/ModelPicker'
import { useVoiceInput } from './chat/useVoiceInput'
import FileIcon from './FileIcon'
import StepList from './StepList'
import { Button } from './ui/button'
import { Progress } from './ui/progress'
import { Textarea } from './ui/textarea'
import { useFileUpload } from './useFileUpload'
import { useModelChoice } from './useModelChoice'

type Props = {
    isSignedIn: boolean
    isSubscribed: boolean
    recent: { id: string; name: string }[]
}

/**
 * Add a file, type a question, and go straight to the answer. The file uploads as
 * soon as it is chosen, so the question can be typed in the meantime.
 */
const NewChat = ({ isSignedIn, isSubscribed, recent }: Props) => {
    const router = useRouter()
    const [file, setFile] = useState<File | null>(null)
    const [question, setQuestion] = useState('')
    const [model, setModel] = useModelChoice()
    const voice = useVoiceInput(question, setQuestion)
    /** set once the file is saved */
    const [fileId, setFileId] = useState<string | null>(null)
    /** send was pressed: the chat opens as soon as the file is saved */
    const [wantsChat, setWantsChat] = useState(false)

    const { upload, reset, explainRejection, isUploading, progress, step, maxSizeMB, dropzoneOptions } =
        useFileUpload(isSubscribed, ({ id }) => setFileId(id))

    const isBusy = isUploading && !fileId

    // fetched ahead, so pressing send changes the page at once
    useEffect(() => {
        if (fileId) router.prefetch(`/dashboard/${fileId}`)
    }, [fileId, router])

    useEffect(() => {
        if (!wantsChat || !fileId) return
        if (question.trim()) saveQuestion(fileId, question.trim())
        router.push(`/dashboard/${fileId}`)
    }, [wantsChat, fileId, question, router])

    // a failed upload must not leave the page waiting to open it
    useEffect(() => {
        if (!isUploading) setWantsChat(false)
    }, [isUploading])

    const choose = (chosen: File) => {
        reset()
        setFileId(null)
        setFile(chosen)
        upload(chosen)
    }

    const remove = () => {
        reset()
        setFileId(null)
        setFile(null)
    }

    const signIn = () => {
        returnToChatAfterSignIn()
        // a full page load, as sign-in leaves the app for Kinde
        window.location.assign('/api/auth/login')
    }

    return (
        <Dropzone
            {...dropzoneOptions}
            disabled={isBusy || !isSignedIn}
            accept={FILE_ACCEPT}
            // a file can be dropped anywhere; only the + button opens the picker
            noClick
            noKeyboard
            onDrop={(accepted, rejected) => {
                if (rejected[0]) return explainRejection(rejected[0])
                if (accepted[0]) choose(accepted[0])
            }}>
            {({ getRootProps, getInputProps, open, isDragActive }) => {
                const send = () => {
                    if (!isSignedIn) return signIn()
                    if (!file) return open()
                    // nothing to chat about until the upload has finished
                    if (isBusy) return
                    // or words still arriving would change the question
                    voice.cancel()
                    // the last try failed
                    if (!fileId && !isUploading) upload(file)
                    setWantsChat(true)
                }

                return (
                    <div
                        {...getRootProps()}
                        className='flex min-h-[calc(100dvh-3.5rem)] flex-col items-center px-4 pb-12 pt-[12vh]'>
                        <input {...getInputProps()} />

                        <h1 className='max-w-2xl text-center text-3xl font-bold sm:text-4xl'>
                            What do you want to <span className='text-blue-600'>ask about?</span>
                        </h1>
                        <p className='mt-3 text-center text-sm text-zinc-600 dark:text-zinc-400'>
                            Add a PDF, Word, Excel, CSV or text file (up to {maxSizeMB} MB), then ask your question.
                        </p>

                        <div
                            className={cn(
                                'mt-8 w-full max-w-2xl rounded-[1.75rem] border bg-white p-2 shadow-lg transition-colors focus-within:border-blue-500 dark:bg-zinc-900',
                                isDragActive ? 'border-dashed border-blue-500' : 'border-zinc-300 dark:border-zinc-700'
                            )}>
                            {file && (
                                <div className='mx-1 mb-1 flex w-fit max-w-full items-center gap-2 rounded-2xl bg-zinc-100 py-1.5 pl-1.5 pr-2 dark:bg-zinc-800'>
                                    <FileIcon name={file.name} />
                                    <span className='min-w-0 truncate text-sm'>{file.name}</span>
                                    {fileId && (
                                        <CheckCircle2 aria-label='uploaded' className='h-4 w-4 shrink-0 text-green-500' />
                                    )}
                                    {!isBusy && !wantsChat && (
                                        <button
                                            type='button'
                                            aria-label='remove the file'
                                            onClick={remove}
                                            className='shrink-0 rounded-full p-1 hover:bg-zinc-200 dark:hover:bg-zinc-700'>
                                            <X className='h-4 w-4' />
                                        </button>
                                    )}
                                </div>
                            )}

                            {/* on a phone the question gets the whole width, with the buttons under it */}
                            <div className='flex flex-wrap items-end justify-end gap-1 sm:flex-nowrap'>
                                <Button
                                    type='button'
                                    variant='ghost'
                                    disabled={isBusy || wantsChat}
                                    aria-label='add a file'
                                    title='Add a file'
                                    onClick={isSignedIn ? open : signIn}
                                    className='h-10 w-10 shrink-0 rounded-full p-0'>
                                    <Plus className='h-6 w-6' />
                                </Button>
                                <Textarea
                                    rows={1}
                                    maxRows={5}
                                    value={question}
                                    disabled={wantsChat}
                                    onChange={(e) => {
                                        // typing takes over from speaking
                                        voice.cancel()
                                        setQuestion(e.target.value)
                                    }}
                                    onKeyDown={(e) => {
                                        const isTouch = window.matchMedia('(pointer: coarse)').matches
                                        if (e.key === 'Enter' && !e.shiftKey && !isTouch && !e.nativeEvent.isComposing) {
                                            e.preventDefault()
                                            send()
                                        }
                                    }}
                                    placeholder={file ? 'Ask a question about it...' : 'Add a file, then ask...'}
                                    className='order-first w-full min-w-0 resize-none sm:order-none sm:w-auto sm:flex-1 border-0 bg-transparent px-2 py-2 text-base focus-visible:ring-0 focus-visible:ring-offset-0'
                                />
                                <div className='mr-auto sm:mr-0'>
                                    <ModelPicker model={model} setModel={setModel} />
                                </div>
                                {voice.isSupported && (
                                    <Button
                                        type='button'
                                        variant='ghost'
                                        disabled={wantsChat || voice.isWriting}
                                        aria-label={voice.isListening ? 'stop listening' : 'speak your question'}
                                        aria-pressed={voice.isListening}
                                        title={voice.isListening ? 'Stop listening' : 'Speak your question'}
                                        onClick={voice.isListening ? voice.stop : voice.start}
                                        className={cn(
                                            'h-10 w-10 shrink-0 rounded-full p-0',
                                            voice.isListening && 'animate-pulse bg-red-600 text-white hover:bg-red-700 hover:text-white'
                                        )}>
                                        <Mic className='h-4 w-4' />
                                    </Button>
                                )}
                                {(file || question.trim()) && (
                                    <Button
                                        type='button'
                                        disabled={isBusy || wantsChat}
                                        aria-label='start the chat'
                                        title={isBusy ? 'Wait for the upload to finish' : file ? 'Start the chat' : 'Add a file first'}
                                        onClick={send}
                                        className='h-10 w-10 shrink-0 rounded-full p-0'>
                                        {wantsChat ? (
                                            <Loader2 className='h-5 w-5 animate-spin' />
                                        ) : (
                                            <ArrowUp className='h-5 w-5' />
                                        )}
                                    </Button>
                                )}
                            </div>
                        </div>

                        {voice.isListening && (
                            <p role='status' className='mt-3 text-xs text-red-600 dark:text-red-400'>
                                Listening... it stops when you pause.
                            </p>
                        )}
                        {voice.isWriting && (
                            <p role='status' className='mt-3 text-xs text-blue-600 dark:text-blue-400'>
                                Writing down what you said...
                            </p>
                        )}

                        {isBusy && (
                            <div className='mt-5 flex w-full max-w-xs flex-col items-center gap-2'>
                                <Progress
                                    indicatorColor={progress === 100 ? 'bg-green-500' : ''}
                                    value={progress}
                                    className='h-1 w-full bg-zinc-200 dark:bg-zinc-800'
                                />
                                <StepList steps={['Uploading file', 'Saving it', 'Ready']} current={step} />
                            </div>
                        )}

                        {!isSignedIn && (
                            <p className='mt-4 text-sm text-zinc-600 dark:text-zinc-400'>
                                It is free.{' '}
                                <button type='button' onClick={signIn} className='font-medium text-blue-600 underline dark:text-blue-400'>
                                    Sign in
                                </button>{' '}
                                to add your file.
                            </p>
                        )}

                        {recent.length > 0 && !file && (
                            <div className='mt-10 w-full max-w-2xl'>
                                <div className='mb-2 flex items-center justify-between text-sm'>
                                    <h2 className='font-medium text-zinc-600 dark:text-zinc-400'>Or continue with</h2>
                                    <Link href='/dashboard' className='text-blue-600 underline dark:text-blue-400'>
                                        All documents
                                    </Link>
                                </div>
                                <ul className='grid gap-2 sm:grid-cols-2'>
                                    {recent.map(({ id, name }) => (
                                        <li key={id} className='min-w-0'>
                                            <Link
                                                href={`/dashboard/${id}`}
                                                className='flex items-center gap-3 rounded-lg border border-zinc-200 bg-white p-2 transition hover:border-blue-500 dark:border-zinc-800 dark:bg-zinc-900'>
                                                <FileIcon name={name} />
                                                <span className='min-w-0 truncate text-sm'>{name}</span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                )
            }}
        </Dropzone>
    )
}

export default NewChat
