'use client'

import { ChatContextProvider } from './ChatContext'
import ChatInput from './ChatInput'
import Messages from './Messages'

/** The chat about several files. Only processed files can be added to one. */
const MultiChatWrapper = ({ chatId }: { chatId: string }) => (
    <ChatContextProvider target={{ chatId }} isReady>
        <div className='relative min-h-full bg-zinc-50 dark:bg-zinc-950 flex flex-col justify-between gap-2'>
            <div className='flex-1 justify-between flex flex-col mb-28 sm:mb-20'>
                <Messages target={{ chatId }} />
            </div>

            <ChatInput />
        </div>
    </ChatContextProvider>
)

export default MultiChatWrapper
