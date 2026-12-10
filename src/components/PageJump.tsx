'use client'

import { createContext } from 'react'

export type PageRequest = {
    page: number
    /** words to highlight there */
    quote?: string
    /** which file, in a chat about several */
    fileName?: string
}

/** Lets a quote in the chat ask the document viewer beside it to show a page. */
export const PageJumpContext = createContext<{
    request: PageRequest | null
    showPage: (request: PageRequest) => void
    /** the viewer has gone there */
    done: () => void
}>({ request: null, showPage: () => { }, done: () => { } })
