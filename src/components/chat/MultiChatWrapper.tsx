'use client'

import { ChatContextProvider } from './ChatContext'
import ChatInput from './ChatInput'
import Messages from './Messages'

/** The chat about several files. Only processed files can be added to one. */
const MultiChatWrapper = ({ chatId }: { chatId: string }) => (
    <ChatContextProvider target={{ chatId }} isReady>
        <div className='relative flex h-full min-h-0 flex-col bg-zinc-50 dark:bg-zinc-950'>
            <div className='flex min-h-0 flex-1 flex-col'>
                <Messages target={{ chatId }} />
            </div>

            <ChatInput />
        </div>
    </ChatContextProvider>
)

export default MultiChatWrapper
