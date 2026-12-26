import { createContext } from 'react'

/** Where the chat's tools go in the header on a phone or tablet, so they do not cover the messages. */
export const ChatToolsSlot = createContext<HTMLElement | null>(null)
