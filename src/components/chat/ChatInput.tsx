import { ArrowUp, Mic, Square } from "lucide-react"
import { Button } from "../ui/button"
import { Textarea } from "../ui/textarea"
import { useContext, useEffect, useRef } from "react"
import { ChatContext } from "./ChatContext"
import { useVoiceInput } from "./useVoiceInput"
import ModelPicker from "./ModelPicker"
import { cn } from "@/lib/utils"

interface ChatInputProps {
    isDisabled?: boolean
}

const ChatInput = ({ isDisabled }: ChatInputProps) => {

    const { addMessage, stopAnswer, handleInputChange, setDraft, isSending, isQueued, message, model, setModel } = useContext(ChatContext);
    const voice = useVoiceInput(message, setDraft)

    const textareaRef = useRef<HTMLTextAreaElement>(null)

    // ready to type with a mouse and keyboard; on phones this would jump the page
    useEffect(() => {
        if (window.matchMedia('(pointer: fine)').matches) textareaRef.current?.focus()
    }, [])

    // On a phone the keyboard covers half the screen, so it closes once the
    // question is sent and the answer can be read. With a real keyboard,
    // stay ready for the next one.
    const afterSending = () => {
        if (window.matchMedia('(pointer: coarse)').matches) textareaRef.current?.blur()
        else textareaRef.current?.focus()
    }

    const send = () => {
        // nothing is sent, so leave the keyboard as it is
        if (!message.trim() || isSending) return
        // or words still arriving would refill the box
        voice.cancel()
        addMessage()
        afterSending()
    }

    return (
        <div className='absolute bottom-0 left-0 w-full'>
            <div className='mx-2 flex flex-row gap-3 md:mx-4 md:last:mb-3'>
                <div className='relative flex h-full min-w-0 flex-1 items-stretch md:flex-col'>
                    <div className='relative flex flex-col w-full flex-grow py-3'>
                        {isQueued ? (
                            <p role='status' className='mb-1 text-xs text-blue-600 dark:text-blue-400'>
                                Your question will be sent as soon as the file is ready.
                            </p>
                        ) : null}
                        {isSending && message.trim() ? (
                            <p role='status' className='mb-1 text-xs text-blue-600 dark:text-blue-400'>
                                Still answering. Wait, or press Stop to send this now.
                            </p>
                        ) : null}
                        {voice.isListening ? (
                            <p role='status' className='mb-1 text-xs text-red-600 dark:text-red-400'>
                                Listening... it stops when you pause. Then press Send.
                            </p>
                        ) : null}
                        {voice.isWriting ? (
                            <p role='status' className='mb-1 text-xs text-blue-600 dark:text-blue-400'>
                                Writing down what you said...
                            </p>
                        ) : null}
                        {/* one bar holding the question and its buttons. On a phone the question
                            gets the whole width, with the buttons under it */}
                        <div className='flex flex-wrap items-end justify-end gap-1 rounded-[1.75rem] sm:flex-nowrap border border-zinc-300 bg-white py-1.5 pl-2 pr-1.5 shadow-sm transition-colors focus-within:border-blue-500 dark:border-zinc-700 dark:bg-zinc-900'>
                            <Textarea
                                disabled={isDisabled}
                                rows={1}
                                ref={textareaRef}
                                maxRows={4}
                                onChange={(e) => {
                                    // typing takes over from speaking
                                    voice.cancel()
                                    handleInputChange(e)
                                }}
                                value={message}
                                onKeyDown={(e) => {
                                    // phones have no Shift+Enter: there Enter starts a new line
                                    // and the button sends
                                    const isTouch = window.matchMedia('(pointer: coarse)').matches
                                    // Enter while picking a suggested word is not "send"
                                    if (e.key === 'Enter' && !e.shiftKey && !isTouch && !e.nativeEvent.isComposing) {
                                        e.preventDefault()
                                        if (isDisabled) return

                                        send()
                                    }
                                }}
                                placeholder='Ask a question...'
                                className='w-full min-w-0 resize-none sm:w-auto sm:flex-1 border-0 bg-transparent px-2 py-1.5 text-base sm:text-sm focus-visible:ring-0 focus-visible:ring-offset-0 scrollbar-thumb-blue scrollbar-thumb-rounded scrollbar-track-blue-lighter scrollbar-w-2 scrolling-touch'
                            />

                            <div className='mr-auto sm:mr-0'>
                                <ModelPicker model={model} setModel={setModel} />
                            </div>

                            {voice.isSupported ? (
                                <Button
                                    type='button'
                                    variant='ghost'
                                    disabled={isDisabled || voice.isWriting}
                                    className={cn('h-9 w-9 shrink-0 rounded-full p-0', voice.isListening && 'animate-pulse bg-red-600 text-white hover:bg-red-700 hover:text-white')}
                                    aria-label={voice.isListening ? 'stop listening' : 'speak your question'}
                                    aria-pressed={voice.isListening}
                                    title={voice.isListening ? 'Stop listening' : 'Speak your question'}
                                    onClick={voice.isListening ? voice.stop : voice.start}>
                                    <Mic className='h-4 w-4' />
                                </Button>
                            ) : null}

                            {/* there is nothing to send until something is written */}
                            {message.trim() || isSending ? (
                                <Button
                                    type='button'
                                    disabled={isDisabled}
                                    className='h-9 w-9 shrink-0 rounded-full p-0'
                                    aria-label={isSending ? 'stop answering' : 'send message'}
                                    title={isSending ? 'Stop' : 'Send'}
                                    onClick={() => {
                                        if (!isSending) return send()
                                        stopAnswer()
                                        afterSending()
                                    }}>
                                    {isSending ? (
                                        <Square className='h-3.5 w-3.5 fill-current' />
                                    ) : (
                                        <ArrowUp className='h-5 w-5' />
                                    )}
                                </Button>
                            ) : null}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default ChatInput