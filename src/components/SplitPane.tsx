'use client'

import {
    CSSProperties,
    KeyboardEvent,
    PointerEvent,
    ReactNode,
    useEffect,
    useRef,
    useState,
} from 'react'

import { PageJumpContext, type PageRequest } from './PageJump'

const STORAGE_KEY = 'docusense-chat-width'
const DEFAULT_CHAT_PERCENT = 43
const MIN_DOCUMENT_PX = 360
const MIN_CHAT_PX = 300
const KEY_STEP = 2

/** Side-by-side panes with a draggable divider on large screens, tabs on small ones. */
const SplitPane = ({ left, right }: { left: ReactNode; right: ReactNode }) => {
    const containerRef = useRef<HTMLDivElement>(null)
    const [chatPercent, setChatPercent] = useState(DEFAULT_CHAT_PERCENT)
    const [isDragging, setIsDragging] = useState(false)
    const [tab, setTab] = useState<'document' | 'chat'>('chat')

    const [request, setRequest] = useState<PageRequest | null>(null)

    const showPage = (next: PageRequest) => {
        setRequest(next)
        // on a small screen the document is behind the other tab
        setTab('document')
    }

    // restore the width chosen last time
    useEffect(() => {
        const saved = Number(localStorage.getItem(STORAGE_KEY))
        if (saved > 0 && saved < 100) setChatPercent(saved)
    }, [])

    const resize = (percent: number) => {
        const total = containerRef.current?.getBoundingClientRect().width
        if (!total) return

        const min = (MIN_CHAT_PX / total) * 100
        const max = 100 - (MIN_DOCUMENT_PX / total) * 100
        const next = Math.min(Math.max(percent, min), max)

        setChatPercent(next)
        localStorage.setItem(STORAGE_KEY, String(next))
    }

    const handlePointerMove = (e: PointerEvent) => {
        if (!isDragging) return
        const rect = containerRef.current!.getBoundingClientRect()
        resize(((rect.right - e.clientX) / rect.width) * 100)
    }

    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        resize(chatPercent + (e.key === 'ArrowLeft' ? KEY_STEP : -KEY_STEP))
    }

    return (
        <PageJumpContext.Provider value={{ request, showPage, done: () => setRequest(null) }}>
        <div
            ref={containerRef}
            style={{ '--chat-width': `${chatPercent}%` } as CSSProperties}
            className={`mx-auto w-full grow lg:flex ${isDragging ? 'select-none' : ''}`}>
            <div className='flex h-11 gap-1 border-b border-gray-200 dark:border-zinc-800 p-1 lg:hidden'>
                {(['document', 'chat'] as const).map((name) => (
                    <button
                        key={name}
                        type='button'
                        aria-pressed={tab === name}
                        onClick={() => setTab(name)}
                        className={`flex-1 rounded-md text-sm font-medium capitalize ${
                            tab === name
                                ? 'bg-blue-600 text-white'
                                : 'text-zinc-500 dark:text-zinc-400'
                        }`}>
                        {name}
                    </button>
                ))}
            </div>

            {/* both stay on the page when hidden, so switching tabs loses nothing */}
            <div className={`min-w-0 flex-1 lg:block ${tab === 'document' ? '' : 'hidden'}`}>{left}</div>

            <div
                role='separator'
                aria-orientation='vertical'
                aria-label='Resize document and chat'
                aria-valuenow={Math.round(chatPercent)}
                tabIndex={0}
                title='Drag to resize. Double-click to reset.'
                onPointerDown={(e) => {
                    e.preventDefault()
                    e.currentTarget.setPointerCapture(e.pointerId)
                    setIsDragging(true)
                }}
                onPointerMove={handlePointerMove}
                onLostPointerCapture={() => setIsDragging(false)}
                onDoubleClick={() => resize(DEFAULT_CHAT_PERCENT)}
                onKeyDown={handleKeyDown}
                className={`group hidden w-2 shrink-0 cursor-col-resize touch-none items-center justify-center border-x border-gray-200 dark:border-zinc-800 hover:bg-blue-100 dark:hover:bg-blue-950 focus-visible:bg-blue-100 dark:focus-visible:bg-blue-950 focus-visible:outline-none lg:flex ${
                    isDragging ? 'bg-blue-100 dark:bg-blue-950' : 'bg-gray-50 dark:bg-zinc-950'
                }`}>
                <span className='h-10 w-1 rounded-full bg-zinc-300 dark:bg-zinc-600 group-hover:bg-blue-500' />
            </div>

            <div
                className={`h-[calc(100dvh-3.5rem-2.75rem)] lg:block lg:h-auto lg:w-[var(--chat-width)] lg:shrink-0 ${tab === 'chat' ? '' : 'hidden'}`}>
                {right}
            </div>
        </div>
        </PageJumpContext.Provider>
    )
}

export default SplitPane
