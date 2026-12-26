import { cn } from "@/lib/utils"
import { ExtendedMessage } from "@/types/message"
import { forwardRef, useContext, useLayoutEffect, useRef, useState } from "react"
import { ChatContext } from "./ChatContext"
import UserAvatar from "../UserAvatar"
import { trpc } from "@/app/_trpc/client"
import LogoMark from "../LogoMark"
import CodeBlock from "./CodeBlock"
import { splitSource } from "./SourceNote"
import AnswerNotes from "./AnswerNotes"
import QuoteNote from "./QuoteNote"
import { splitQuotes } from "@/lib/quotes"
import { splitExports } from "@/lib/export"
import ExportButton from "./ExportButton"
import CopyButton from "./CopyButton"
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { format } from "date-fns"
import { ChevronDown } from "lucide-react"

interface MessageProps {
    message: ExtendedMessage
    isNextMessageSamePerson: boolean
}

const Message = forwardRef<HTMLDivElement, MessageProps>(({ message, isNextMessageSamePerson }, ref) => {
    // asked once and shared by all the messages
    const { data: profile } = trpc.getProfile.useQuery(undefined, { staleTime: Infinity })

    const { isMultiFile, askAgain, isSending } = useContext(ChatContext)

    // waiting for the answer, or the answer is still arriving
    const isAnswering = message.id === 'loading-message' || message.id === 'ai-response'

    const answer = !message.isUserMessage && typeof message.text === 'string'
        ? splitSource(message.text)
        : undefined

    // the words the answer relies on are shown apart from the answer
    const quoted = answer ? splitQuotes(answer.text) : undefined

    // files the user asked for are shown as download buttons
    const exported = quoted ? splitExports(quoted.text) : undefined

    // a long question shows two lines, and opens to show the rest
    const questionRef = useRef<HTMLDivElement>(null)
    const [isQuestionOpen, setIsQuestionOpen] = useState(false)
    const [isQuestionLong, setIsQuestionLong] = useState(false)
    useLayoutEffect(() => {
        const box = questionRef.current
        if (!box || !message.isUserMessage) return
        const measure = () => { if (!isQuestionOpen) setIsQuestionLong(box.scrollHeight > box.clientHeight + 1) }
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(box)
        return () => observer.disconnect()
    }, [message.isUserMessage, message.text, isQuestionOpen])

    return (
        <div
            data-message-id={message.id}
            className={cn('relative flex items-end', {
                'justify-end': message.isUserMessage,
            })}>
            {/* seen whole as soon as the top of the message is reached, however long it is */}
            <div ref={ref} aria-hidden className='pointer-events-none absolute left-0 top-0 h-px w-px' />
            {/* on a phone the colours tell who is speaking, and the room goes to the text */}
            <div
                className={cn(
                    'relative hidden h-8 w-8 shrink-0 items-center justify-center sm:flex',
                    {
                        'order-2': message.isUserMessage,
                        'order-1': !message.isUserMessage,
                        invisible: isNextMessageSamePerson,
                    }
                )}>
                {message.isUserMessage ? (
                    <UserAvatar className='h-8 w-8 text-sm' imageUrl={profile?.imageUrl ?? ''} email={profile?.email} />
                ) : (
                    <LogoMark className={cn('h-full w-full', { 'logo-answering': isAnswering })} />
                )}
            </div>
            <div
                className={cn(
                    'flex min-w-0 flex-col space-y-2 text-sm sm:mx-2 sm:max-w-[85%] sm:text-base',
                    {
                        'order-1 max-w-[85%] items-end': message.isUserMessage,
                        'order-2 max-w-full items-start': !message.isUserMessage,
                    }
                )}>
                <div
                    className={cn(
                        'px-3 py-2 sm:px-4 rounded-lg inline-block max-w-full break-words',
                        {
                            'bg-blue-100 text-blue-950 dark:bg-blue-500/20 dark:text-blue-50':
                                message.isUserMessage,
                            'bg-gray-200 dark:bg-zinc-800 text-gray-900 dark:text-zinc-100':
                                !message.isUserMessage,
                            'rounded-br-none':
                                !isNextMessageSamePerson &&
                                message.isUserMessage,
                            'rounded-bl-none':
                                !isNextMessageSamePerson &&
                                !message.isUserMessage,
                        }
                    )}>
                    {/* in the corner, with the first lines wrapping round it */}
                    {exported?.text && !isAnswering ? (
                        <CopyButton markdown={exported.text} className='float-right -mr-2 -mt-1 ml-1 sm:-mr-3' />
                    ) : null}
                    {typeof message.text === 'string' ? (
                        <div ref={questionRef} className={cn({ 'line-clamp-2': message.isUserMessage && !isQuestionOpen })}>
                        <ReactMarkdown
                            // also turns bare web addresses into links
                            remarkPlugins={[remarkGfm]}
                            components={{
                                pre: ({ node, ...props }) => <CodeBlock {...props} />,
                                a: ({ node, ...props }) => (
                                    <a {...props} target='_blank' rel='noopener noreferrer' />
                                ),
                            }}
                            // the default article spacing is too airy for a chat bubble
                            className={cn('prose prose-sm sm:prose-base dark:prose-invert max-w-none prose-pre:overflow-x-auto leading-[1.375rem] sm:leading-6 prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5 prose-headings:mt-3 prose-headings:mb-1 prose-table:my-2 [&_table]:block [&_table]:overflow-x-auto [&_li>p]:my-0 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0', {
                                // keep the line breaks the user typed
                                'text-blue-950 dark:text-blue-50 [&_p]:whitespace-pre-line': message.isUserMessage,
                            })}
                        >
                            {exported ? exported.text : message.text}
                        </ReactMarkdown>
                        </div>
                    ) : (
                        message.text
                    )}
                    {/* a short answer does not leave the copy button hanging over the lines below */}
                    <div className='clear-both' />
                    {exported?.files.map((file, i) => (
                        // a block still open once the answer is complete is used as it is
                        <ExportButton key={i} file={{ ...file, isComplete: file.isComplete || !isAnswering }} isMultiFile={isMultiFile} />
                    ))}
                    {quoted ? <QuoteNote quotes={quoted.quotes} isMultiFile={isMultiFile} /> : null}
                    {answer ? (
                        <AnswerNotes
                            source={answer.source}
                            retrieval={message.retrieval}
                            isMultiFile={isMultiFile}
                            onAskAgain={isSending ? undefined : () => askAgain(message.id)}
                        />
                    ) : null}
                    {message.id !== 'loading-message' ? (
                        <div
                            className={cn(
                                'flex items-center justify-between gap-3 text-xs select-none mt-0.5 w-full',
                                {
                                    'text-zinc-500 dark:text-zinc-400': !message.isUserMessage,
                                    'text-blue-500 dark:text-blue-300': message.isUserMessage,
                                }
                            )}>
                            {message.isUserMessage && (isQuestionLong || isQuestionOpen) ? (
                                <button
                                    type='button'
                                    onClick={() => setIsQuestionOpen((open) => !open)}
                                    aria-expanded={isQuestionOpen}
                                    aria-label={isQuestionOpen ? 'Show less of the question' : 'Show all of the question'}
                                    className='-m-1 rounded p-1 hover:bg-black/5 dark:hover:bg-white/10'>
                                    <ChevronDown className={cn('h-4 w-4 transition-transform', { 'rotate-180': isQuestionOpen })} />
                                </button>
                            ) : null}
                            <span className='ml-auto'>
                                {format(
                                    new Date(message.createdAt),
                                    'HH:mm'
                                )}
                            </span>
                        </div>
                    ) : null}
                </div>
            </div>
        </div>
    )
})

Message.displayName = "Message"
export default Message