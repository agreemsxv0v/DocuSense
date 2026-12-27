import { ReactNode, createContext, useEffect, useRef, useState } from "react";
import { useToast } from "../ui/use-toast";
import { useMutation } from "@tanstack/react-query";
import { trpc } from "@/app/_trpc/client";
import { INFINITE_QUERY_LIMIT } from "@/config/infinite-query";
import type { ChatEvent, ChatStep, ChatTarget } from "@/types/chat";
import type { ModelChoice } from "@/lib/models";
import { useModelChoice } from "../useModelChoice";
import { takeQuestion } from "@/lib/pending-question";
import { latestAttempt } from "@/lib/restart";

/** A failure the server reported: the question was taken back, and nothing more will come. */
class AnswerError extends Error {}

type StreamResponse = {
    addMessage: () => void,
    /** sends a question that was not typed, such as a suggested one */
    askQuestion: (question: string) => void,
    /** asks the question of a saved answer again, for a new one */
    askAgain: (answerId: string) => void,
    /** asks a question that got no answer again, in its place */
    retryQuestion: (questionId: string, text: string) => void,
    /** gives up on the answer that is arriving; the question stays in the chat */
    stopAnswer: () => void,
    message: string,
    /** puts text in the question box, such as what was spoken */
    setDraft: (text: string) => void,
    handleInputChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void,
    isLoading: boolean,
    isQueued: boolean,
    /** until the whole answer has arrived */
    isSending: boolean,
    /** what the server has started doing for the current question */
    steps: ChatStep[],
    isMultiFile: boolean,
    /** which model answers the next question */
    model: ModelChoice,
    setModel: (model: ModelChoice) => void,
}

export const ChatContext = createContext<StreamResponse>({
    addMessage: () => { },
    askQuestion: () => { },
    askAgain: () => { },
    retryQuestion: () => { },
    stopAnswer: () => { },
    message: '',
    setDraft: () => { },
    handleInputChange: () => { },
    isLoading: false,
    isQueued: false,
    isSending: false,
    steps: [],
    isMultiFile: false,
    model: 'fast',
    setModel: () => { },
})


interface Props {
    target: ChatTarget
    /** false while the file is still being processed */
    isReady: boolean
    children: ReactNode
}

export const ChatContextProvider = ({ target, isReady, children }: Props) => {
    const [message, setMessage] = useState<string>('')
    const [isLoading, setIsLoading] = useState<boolean>(false)
    const [isQueued, setIsQueued] = useState<boolean>(false)
    const [steps, setSteps] = useState<ChatStep[]>([])
    const [model, setModel] = useModelChoice()

    const utils = trpc.useUtils()

    const { toast } = useToast()
    const backupMessage = useRef('');
    const abort = useRef<AbortController>();
    // the saved question being answered, once the server has said which it is
    const serverQuestionId = useRef<string | null>(null)
    // the server took the question, so it may still write the answer if the connection drops
    const isReceived = useRef(false)
    // Stop was pressed before the server said which question it was
    const isStopWanted = useRef(false)
    const { mutate: markStopped } = trpc.stopAnswer.useMutation()

    const { mutate: sendMessage, isLoading: isSending } = useMutation({
        mutationFn: async ({
            message,
            fresh,
            replaces,
        }: {
            message: string
            fresh?: boolean
            replaces?: string
        }) => {
            const response = await fetch('/api/message', {
                method: 'POST',
                signal: abort.current?.signal,
                body: JSON.stringify({
                    ...target,
                    message,
                    fresh,
                    model,
                    replaces,
                }),
            })
            serverQuestionId.current = response.headers.get('X-Question-Id')
            if (isStopWanted.current) stopAnswer()

            if (response.status === 401) window.location.replace('/api/auth/login')

            if (!response.ok) {
                throw new AnswerError((await response.text()) || 'Failed to send message')
            }
            isReceived.current = true

            const reader = response.body!.getReader()
            const decoder = new TextDecoder()
            let buffer = ''
            let done = false

            // accumulated response
            let accResponse = ''
            let retrieval: string | null = null

            while (!done) {
                const { value, done: doneReading } = await reader.read()
                done = doneReading
                buffer += decoder.decode(value, { stream: !done })

                const lines = buffer.split('\n')
                buffer = lines.pop()!

                for (const line of lines.filter(Boolean)) {
                    const event: ChatEvent = JSON.parse(line)

                    if ('error' in event) throw new AnswerError(event.error)
                    if ('step' in event) {
                        setSteps((previous) => [...previous, event.step])
                        continue
                    }

                    if ('retrieval' in event) {
                        retrieval = event.retrieval
                        continue
                    }

                    // an answer that broke off is started again from the top
                    accResponse = latestAttempt(accResponse + event.text)
                    setIsLoading(false)

                    // append chunk to the actual message
                    utils.getFileMessages.setInfiniteData(
                        { ...target, limit: INFINITE_QUERY_LIMIT },
                        (old) => {
                            if (!old) return { pages: [], pageParams: [] }

                            let isAiResponseCreated = old.pages.some(
                                (page) =>
                                    page.messages.some(
                                        (message) => message.id === 'ai-response'
                                    )
                            )

                            let updatedPages = old.pages.map((page) => {
                                if (page === old.pages[0]) {
                                    let updatedMessages

                                    if (!isAiResponseCreated) {
                                        updatedMessages = [
                                            {
                                                createdAt: new Date().toISOString(),
                                                id: 'ai-response',
                                                text: accResponse,
                                                isUserMessage: false,
                                                retrieval,
                                            },
                                            ...page.messages,
                                        ]
                                    } else {
                                        updatedMessages = page.messages.map(
                                            (message) => {
                                                if (message.id === 'ai-response') {
                                                    return {
                                                        ...message,
                                                        text: accResponse,
                                                    }
                                                }
                                                return message
                                            }
                                        )
                                    }

                                    return {
                                        ...page,
                                        messages: updatedMessages,
                                    }
                                }

                                return page
                            })

                            return { ...old, pages: updatedPages }
                        }
                    )
                }
            }
        },

        onMutate: async ({ message, replaces }) => {
            backupMessage.current = message
            // made here, so that Stop works from the first moment
            abort.current = new AbortController()
            serverQuestionId.current = null
            isReceived.current = false
            isStopWanted.current = false
            setMessage('')

            // step 1
            await utils.getFileMessages.cancel()

            // step 2
            // temporary until saved; crypto.randomUUID is missing on plain http (phone testing)
            const questionId = `question-${Date.now()}`

            // step 3
            utils.getFileMessages.setInfiniteData(
                { ...target, limit: INFINITE_QUERY_LIMIT },
                (old) => {
                    const question = {
                        createdAt: new Date().toISOString(),
                        id: questionId,
                        text: message,
                        isUserMessage: true,
                        retrieval: null,
                    }

                    if (!old?.pages.length) {
                        return {
                            pages: [{ messages: [question], nextCursor: undefined }],
                            pageParams: [undefined],
                        }
                    }

                    // the one asked again in its place goes
                    let newPages = old.pages.map((page) => ({
                        ...page,
                        messages: page.messages.filter(({ id }) => id !== replaces),
                    }))
                    let latestPage = newPages[0]!

                    latestPage.messages = [question, ...latestPage.messages]

                    newPages[0] = latestPage
                    return {
                        ...old,
                        pages: newPages,
                    }
                },
            )

            setSteps([])
            setIsLoading(true)
            return { questionId }
        },
        onError: (error, __, context) => {
            // stopping was asked for: drop the half answer and leave the question
            if (abort.current?.signal.aborted) {
                utils.getFileMessages.setInfiniteData(
                    { ...target, limit: INFINITE_QUERY_LIMIT },
                    (old) =>
                        old && {
                            ...old,
                            pages: old.pages.map((page) => ({
                                ...page,
                                messages: page.messages.filter(({ id }) => id !== 'ai-response'),
                            })),
                        }
                )
                return
            }

            // the connection broke while the answer was coming: the server goes on writing it,
            // and the question stays, to show it there once it is saved
            if (isReceived.current && !(error instanceof AnswerError)) {
                utils.getFileMessages.setInfiniteData(
                    { ...target, limit: INFINITE_QUERY_LIMIT },
                    (old) =>
                        old && {
                            ...old,
                            pages: old.pages.map((page) => ({
                                ...page,
                                messages: page.messages.filter(({ id }) => id !== 'ai-response'),
                            })),
                        }
                )
                toast({
                    title: 'Connection lost',
                    description: 'The answer is still being written, and will appear under your question when it is ready.',
                })
                return
            }

            toast({
                title: 'No answer this time',
                description: (error as Error).message.slice(0, 200),
                variant: 'destructive',
            })
            // anything typed while waiting is kept
            setMessage((typed) => typed || backupMessage.current)
            utils.getFileMessages.setInfiniteData(
                { ...target, limit: INFINITE_QUERY_LIMIT },
                (old) =>
                    old && {
                        ...old,
                        pages: old.pages.map((page) => ({
                            ...page,
                            messages: page.messages.filter(
                                ({ id }) => id !== context?.questionId && id !== 'ai-response'
                            ),
                        })),
                    }
            )
        },
        onSettled: async () => {
            setIsLoading(false)

            await utils.getFileMessages.invalidate(target)
            // how many messages each chat about the file has
            utils.getFileChats.invalidate()
        },
    })

    const setDraft = (text: string) => {
        setMessage(text)
        // editing a waiting question takes it out of the queue
        setIsQueued(false)
    }

    const handleInputChange = (
        e: React.ChangeEvent<HTMLTextAreaElement>
    ) => setDraft(e.target.value)

    const addMessage = () => {
        // one answer at a time: a second one would overwrite the one still arriving
        if (!message.trim() || isSending) return
        if (!isReady) return setIsQueued(true)
        sendMessage({ message })
    }

    const askQuestion = (question: string) => {
        if (isSending || !isReady) return
        sendMessage({ message: question })
    }

    const askAgain = (answerId: string) => {
        if (isSending || !isReady) return
        const loaded = utils.getFileMessages.getInfiniteData({ ...target, limit: INFINITE_QUERY_LIMIT })
        // newest first, so the question is the next one of the user's after the answer
        const messages = loaded?.pages.flatMap((page) => page.messages) ?? []
        const at = messages.findIndex(({ id }) => id === answerId)
        const question = at < 0 ? undefined : messages.slice(at + 1).find((m) => m.isUserMessage)
        if (typeof question?.text === 'string') sendMessage({ message: question.text, fresh: true })
    }

    function stopAnswer() {
        const questionId = serverQuestionId.current
        if (!questionId && !isStopWanted.current) {
            // the server is about to say which question it is, so that it can be told: wait for that
            isStopWanted.current = true
            // unless it takes too long, when stopping now matters more (this answer's, not a later one)
            const controller = abort.current
            setTimeout(() => controller?.abort(), 3000)
            return
        }
        abort.current?.abort()
        // otherwise the server would still save the answer
        if (questionId) {
            markStopped({ questionId }, { onSettled: () => utils.getFileMessages.invalidate(target) })
        }
    }

    const retryQuestion = (questionId: string, text: string) => {
        if (isSending || !isReady) return
        sendMessage({ message: text, replaces: questionId })
    }

    // a question typed on the new chat page, before the file was uploaded
    // or for another chat about a file the user already had
    const questionFor = 'fileId' in target ? target.fileId : target.chatId
    useEffect(() => {
        const question = takeQuestion(questionFor)
        if (!question) return
        setMessage(question)
        setIsQueued(true)
    }, [questionFor])

    // send the waiting question once the file is ready
    useEffect(() => {
        if (!isReady || !isQueued) return
        setIsQueued(false)
        sendMessage({ message })
    }, [isReady, isQueued, message, sendMessage])

    return (
        <ChatContext.Provider
            value={{
                addMessage,
                askQuestion,
                askAgain,
                retryQuestion,
                stopAnswer,
                message,
                setDraft,
                handleInputChange,
                isLoading,
                isQueued,
                isSending,
                steps,
                isMultiFile: 'chatId' in target,
                model,
                setModel,
            }}>
            {children}
        </ChatContext.Provider>
    )
}