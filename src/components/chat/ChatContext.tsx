import { ReactNode, createContext, useEffect, useRef, useState } from "react";
import { useToast } from "../ui/use-toast";
import { useMutation } from "@tanstack/react-query";
import { trpc } from "@/app/_trpc/client";
import { INFINITE_QUERY_LIMIT } from "@/config/infinite-query";
import type { ChatEvent, ChatStep, ChatTarget } from "@/types/chat";
import { isModelChoice, type ModelChoice } from "@/lib/models";

const MODEL_KEY = 'docusense-model'

type StreamResponse = {
    addMessage: () => void,
    /** sends a question that was not typed, such as a suggested one */
    askQuestion: (question: string) => void,
    /** asks the question of a saved answer again, for a new one */
    askAgain: (answerId: string) => void,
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
    const [model, setModelState] = useState<ModelChoice>('fast')

    // the choice of last time; read after loading, as the server cannot know it
    useEffect(() => {
        try {
            const saved = localStorage.getItem(MODEL_KEY)
            if (isModelChoice(saved)) setModelState(saved)
        } catch {
            // storage can be blocked: the choice then lasts until the page is closed
        }
    }, [])

    const setModel = (choice: ModelChoice) => {
        setModelState(choice)
        try {
            localStorage.setItem(MODEL_KEY, choice)
        } catch {
            // not remembered, which is fine
        }
    }

    const utils = trpc.useUtils()

    const { toast } = useToast()
    const backupMessage = useRef('');
    const abort = useRef<AbortController>();

    const { mutate: sendMessage, isLoading: isSending } = useMutation({
        mutationFn: async ({
            message,
            fresh,
        }: {
            message: string
            fresh?: boolean
        }) => {
            const response = await fetch('/api/message', {
                method: 'POST',
                signal: abort.current?.signal,
                body: JSON.stringify({
                    ...target,
                    message,
                    fresh,
                    model,
                }),
            })

            if (response.status === 401) window.location.replace('/api/auth/login')

            if (!response.ok) {
                throw new Error((await response.text()) || 'Failed to send message')
            }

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

                    if ('error' in event) throw new Error(event.error)
                    if ('step' in event) {
                        setSteps((previous) => [...previous, event.step])
                        continue
                    }

                    if ('retrieval' in event) {
                        retrieval = event.retrieval
                        continue
                    }

                    accResponse += event.text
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

        onMutate: async ({ message }) => {
            backupMessage.current = message
            // made here, so that Stop works from the first moment
            abort.current = new AbortController()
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

                    let newPages = [...old.pages]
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

    const stopAnswer = () => abort.current?.abort()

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