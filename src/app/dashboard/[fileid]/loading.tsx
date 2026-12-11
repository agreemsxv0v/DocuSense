import { Loader2 } from 'lucide-react'

// Shown the moment the chat is opened, while the server is still fetching the file
const Loading = () => (
    <div className='flex h-[calc(100dvh-3.5rem)] w-full'>
        <div className='hidden flex-1 p-6 lg:block'>
            <div className='h-full animate-pulse rounded-md bg-zinc-200/70 dark:bg-zinc-900' />
        </div>
        <div
            role='status'
            className='flex w-full flex-col items-center justify-center gap-3 bg-zinc-50 dark:bg-zinc-950 lg:w-[45%] lg:border-l lg:border-zinc-200 lg:dark:border-zinc-800'>
            <Loader2 className='h-8 w-8 animate-spin text-blue-500' />
            <p className='text-sm text-zinc-600 dark:text-zinc-400'>Opening your chat...</p>
        </div>
    </div>
)

export default Loading
