'use client'

import { useContext } from 'react'
import Skeleton from 'react-loading-skeleton'
import { trpc } from '@/app/_trpc/client'
import { ChatContext } from './ChatContext'

/** A few questions about the file, to start with one tap. */
const SuggestedQuestions = ({ fileId }: { fileId: string }) => {
    const { askQuestion } = useContext(ChatContext)
    const { data: questions, isLoading } = trpc.getSuggestedQuestions.useQuery(
        { fileId },
        // each time costs one AI request, so ask once while the page is open
        { staleTime: Infinity, cacheTime: Infinity, retry: false, refetchOnWindowFocus: false }
    )

    if (isLoading) {
        return (
            <div className='mt-3 w-full max-w-sm' aria-label='thinking of questions'>
                <Skeleton count={3} className='mb-2 h-9' />
            </div>
        )
    }

    return (
        <div className='mt-3 flex w-full max-w-sm flex-col gap-2'>
            {questions?.map((question) => (
                <button
                    key={question}
                    type='button'
                    onClick={() => askQuestion(question)}
                    className='rounded-md border border-zinc-300 bg-white px-3 py-2 text-left text-sm transition hover:border-blue-500 hover:bg-blue-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-blue-950'>
                    {question}
                </button>
            ))}
        </div>
    )
}

export default SuggestedQuestions
