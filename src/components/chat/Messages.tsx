import { trpc } from "@/app/_trpc/client"
import { INFINITE_QUERY_LIMIT } from "@/config/infinite-query"
import { MessageSquare } from "lucide-react"
import Skeleton from "react-loading-skeleton"
import Message from "./Message"
import AnswerProgress from "./AnswerProgress"
import SuggestedQuestions from "./SuggestedQuestions"
import ClearChatButton from "./ClearChatButton"
import JobMatchButton from "./JobMatchButton"
import { useContext, useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { ChatContext } from "./ChatContext"
import { useIntersection } from '@mantine/hooks'
import type { ChatTarget } from "@/types/chat"
import type { ExtendedMessage } from "@/types/message"
import { ChatToolsSlot } from "./ChatToolsSlot"
import ChatToolsMenu from "./ChatToolsMenu"
import UnansweredNote from "./UnansweredNote"
import FileChatsSwitcher, { useFileChats } from "./FileChats"
import { unansweredQuestions, unansweredState } from "@/lib/unanswered"

/** How often the chat looks for an answer still being written after the page lost it. */
const WAITING_REFRESH_MS = 5_000

const TOOL_BUTTON = 'flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-600 shadow-md dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'

interface MessagesProps {
    target: ChatTarget
}

type Turn = { question?: ExtendedMessage; messages: ExtendedMessage[] }

/**
 * The messages, newest first, as turns: a question and what answered it, oldest first within the turn.
 * Answers with no question before them, such as after one was deleted, make a turn of their own.
 */
const toTurns = (newestFirst: ExtendedMessage[]): Turn[] => {
    const turns: Turn[] = []
    for (const message of [...newestFirst].reverse()) {
        const current = turns[turns.length - 1]
        if (message.isUserMessage || !current) turns.push({ question: message.isUserMessage ? message : undefined, messages: [message] })
        else current.messages.push(message)
    }
    return turns.reverse()
}

const Messages = ({ target }: MessagesProps) => {
    const { isLoading: isAiThinking, isSending } = useContext(ChatContext)
    const { data, isLoading, fetchNextPage } = trpc.getFileMessages.useInfiniteQuery({
        ...target,
        limit: INFINITE_QUERY_LIMIT
    },
        {
            getNextPageParam: (lastPage) =>
                lastPage?.nextCursor,
            keepPreviousData: true,
            // an answer is still on its way: look again until it is there, or cannot come
            refetchInterval: (data) =>
                data && unansweredQuestions(data.pages.flatMap((page) => page.messages)).some((question) => unansweredState(question) === 'writing')
                    ? WAITING_REFRESH_MS
                    : false,
        }
    )

    const messages = data?.pages.flatMap(
        (page) => page.messages
    )

    const loadingMessage = {
        createdAt: new Date().toISOString(),
        id: 'loading-message',
        isUserMessage: false,
        text: <AnswerProgress />,
    }

    const combinedMessages: ExtendedMessage[] = [
        ...(isAiThinking ? [loadingMessage] : []),
        ...(messages ?? []),
    ]

    // the other chats about this file, if it is one file
    const fileChats = useFileChats(target)

    const unanswered = new Set(unansweredQuestions(messages ?? []).map(({ id }) => id))

    const lastMessageRef = useRef<HTMLDivElement>(null)
    const toolsSlot = useContext(ChatToolsSlot)

    const { ref, entry } = useIntersection({
        root: lastMessageRef.current,
        threshold: 1,
    })

    // a new question brings the chat to the end, even after reading older messages.
    // The list is drawn bottom up, so its end is at 0.
    const listRef = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (isSending) listRef.current?.scrollTo({ top: 0 })
    }, [isSending])

    useEffect(() => {
        if (entry?.isIntersecting) {
            fetchNextPage()
        }
    }, [entry, fetchNextPage])

    return (
        // the tools are placed in here, so a notice above the chat never has them over it
        <div className='relative flex min-h-0 flex-1 flex-col'>
        {/* on a computer the tools float at the top left of the chat; on smaller screens they are in the header's menu */}
        <div className='absolute left-3 top-2 z-20 hidden gap-2 lg:flex'>
            {fileChats ? <FileChatsSwitcher chats={fileChats} className={`${TOOL_BUTTON} hover:text-blue-600 dark:hover:text-blue-400`} /> : null}
            {/* a resume is a single file */}
            {'fileId' in target ? <JobMatchButton fileId={target.fileId} className={`${TOOL_BUTTON} hover:text-blue-600 dark:hover:text-blue-400`} /> : null}
            {/* not while an answer is arriving, as it would be saved after the clearing */}
            {messages?.length && !isSending ? <ClearChatButton target={target} className={TOOL_BUTTON} /> : null}
        </div>
        {toolsSlot ? createPortal(<ChatToolsMenu target={target} canClear={Boolean(messages?.length) && !isSending} fileChats={fileChats} />, toolsSlot) : null}
        <div ref={listRef} className='flex min-h-0 flex-1 border-zinc-200 dark:border-zinc-800 flex-col-reverse gap-3 p-2 sm:gap-4 sm:p-3 lg:pt-12 overflow-y-auto scrollbar-thumb-blue scrollbar-thumb-rounded scrollbar-track-blue-lighter scrollbar-w-2 scrolling-touch lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden'>
            {/* the end of the chat, kept clear of the question box floating over it */}
            <div aria-hidden className='shrink-0' style={{ height: 'var(--chat-input-h, 0px)' }} />
            {combinedMessages && combinedMessages.length > 0 ? (
                toTurns(combinedMessages).map((turn) => (
                    // a turn keeps its question in view while its answer is read
                    <div key={turn.messages[0]!.id} className='flex flex-col gap-3 sm:gap-4'>
                        {turn.messages.map((message) => {
                            const i = combinedMessages.indexOf(message)
                            // the message drawn just below this one
                            const isNextMessageSamePerson = combinedMessages[i - 1]?.isUserMessage === message.isUserMessage
                            return (
                                <Message
                                    key={message.id}
                                    // the oldest one loads the older messages when it is reached
                                    ref={i === combinedMessages.length - 1 ? ref : undefined}
                                    message={message}
                                    isNextMessageSamePerson={isNextMessageSamePerson}
                                />
                            )
                        })}
                        {turn.question && unanswered.has(turn.question.id) ? <UnansweredNote question={turn.question} /> : null}
                    </div>
                ))
            ) : isLoading ? (<div className='w-full flex flex-col gap-2'>
                <Skeleton className='h-16' />
                <Skeleton className='h-16' />
                <Skeleton className='h-16' />
                <Skeleton className='h-16' />
            </div>) : (
                <div className='flex-1 flex flex-col items-center justify-center gap-2 px-4 text-center'>
                    <MessageSquare className='h-8 w-8 text-blue-500' />
                    <h3 className='font-semibold text-xl'>
                        You&apos;re all set!
                    </h3>
                    <p className='text-zinc-500 dark:text-zinc-400 text-sm'>
                        Ask your first question to get started.
                    </p>
                    {'fileId' in target ? <SuggestedQuestions fileId={target.fileId} /> : null}
                </div>
            )}
        </div>
        </div>
    )


}

export default Messages