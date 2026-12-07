import { cn } from "@/lib/utils"
import { ExtendedMessage } from "@/types/message"
import { forwardRef } from "react"
import { Icons } from "../Icons"
import ReactMarkdown from 'react-markdown'
import { format } from "date-fns"

interface MessageProps {
    message: ExtendedMessage
    isNextMessageSamePerson: boolean
}

const Message = forwardRef<HTMLDivElement, MessageProps>(({ message, isNextMessageSamePerson }, ref) => {
    return (
        <div className={cn('flex items-end', {
            'justify-end': message.isUserMessage,
        })}>
            <div
                ref={ref}
                className={cn(
                    'relative flex h-6 w-6 shrink-0 aspect-square items-center justify-center',
                    {
                        'order-2 bg-blue-600 rounded-sm':
                            message.isUserMessage,
                        'order-1 bg-zinc-800 rounded-sm':
                            !message.isUserMessage,
                        invisible: isNextMessageSamePerson,
                    }
                )}>
                {message.isUserMessage ? (
                    <Icons.user className='fill-zinc-200 text-zinc-200 h-3/4 w-3/4' />
                ) : (
                    <Icons.logo className='fill-zinc-300 h-3/4 w-3/4' />
                )}
            </div>
            <div
                className={cn(
                    'flex min-w-0 max-w-[85%] flex-col space-y-2 text-base mx-2',
                    {
                        'order-1 items-end': message.isUserMessage,
                        'order-2 items-start': !message.isUserMessage,
                    }
                )}>
                <div
                    className={cn(
                        'px-4 py-2 rounded-lg inline-block max-w-full break-words',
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
                    {typeof message.text === 'string' ? (
                        <ReactMarkdown
                            className={cn('prose dark:prose-invert max-w-none prose-pre:overflow-x-auto', {
                                'text-blue-950 dark:text-blue-50': message.isUserMessage,
                            })}
                        >
                            {message.text}
                        </ReactMarkdown>
                    ) : (
                        message.text
                    )}
                    {message.id !== 'loading-message' ? (
                        <div
                            className={cn(
                                'text-xs select-none mt-2 w-full text-right',
                                {
                                    'text-zinc-500 dark:text-zinc-400': !message.isUserMessage,
                                    'text-blue-500 dark:text-blue-300': message.isUserMessage,
                                }
                            )}>
                            {format(
                                new Date(message.createdAt),
                                'HH:mm'
                            )}
                        </div>
                    ) : null}
                </div>
            </div>
        </div>
    )
})

Message.displayName = "Message"
export default Message