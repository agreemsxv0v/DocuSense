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

import { FileText, MessageSquare, PanelLeftClose, PanelLeftOpen } from 'lucide-react'

import { PageJumpContext, type PageRequest } from './PageJump'
import { ChatToolsSlot } from './chat/ChatToolsSlot'

const STORAGE_KEY = 'docusense-chat-width'
const HIDDEN_KEY = 'docusense-document-hidden'
const DEFAULT_CHAT_PERCENT = 43
const MIN_DOCUMENT_PX = 360
const MIN_CHAT_PX = 300
const KEY_STEP = 2

const VIEWS = [
    { name: 'document', label: 'Document', Icon: FileText },
    { name: 'chat', label: 'Chat', Icon: MessageSquare },
] as const

/**
 * Side-by-side panes with a draggable divider on large screens. On smaller ones, one compact row:
 * the file's name, a switch between the document and the chat, and the chat's tools.
 */
const SplitPane = ({ left, right, title }: { left: ReactNode; right: ReactNode; title?: string }) => {
    const containerRef = useRef<HTMLDivElement>(null)
    const [chatPercent, setChatPercent] = useState(DEFAULT_CHAT_PERCENT)
    const [isDragging, setIsDragging] = useState(false)
    const [tab, setTab] = useState<'document' | 'chat'>('chat')
    // on a large screen the document can be folded away, leaving the whole width to the chat
    const [isDocumentHidden, setIsDocumentHidden] = useState(false)

    const [request, setRequest] = useState<PageRequest | null>(null)
    // the chat puts its tools here
    const [toolsSlot, setToolsSlot] = useState<HTMLDivElement | null>(null)

    const showPage = (next: PageRequest) => {
        setRequest(next)
        // on a small screen the document is behind the other tab
        setTab('document')
        showDocument(true)
    }

    const showDocument = (isShown: boolean) => {
        setIsDocumentHidden(!isShown)
        localStorage.setItem(HIDDEN_KEY, isShown ? '0' : '1')
    }

    // restore the width chosen last time
    useEffect(() => {
        const saved = Number(localStorage.getItem(STORAGE_KEY))
        if (saved > 0 && saved < 100) setChatPercent(saved)
        setIsDocumentHidden(localStorage.getItem(HIDDEN_KEY) === '1')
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
        if (!isDragging || isDocumentHidden) return
        const rect = containerRef.current!.getBoundingClientRect()
        resize(((rect.right - e.clientX) / rect.width) * 100)
    }

    const handleKeyDown = (e: KeyboardEvent) => {
        if (isDocumentHidden || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
        e.preventDefault()
        resize(chatPercent + (e.key === 'ArrowLeft' ? KEY_STEP : -KEY_STEP))
    }

    return (
        <PageJumpContext.Provider value={{ request, showPage, done: () => setRequest(null) }}>
        <ChatToolsSlot.Provider value={toolsSlot}>
        <div
            ref={containerRef}
            style={{ '--chat-width': `${chatPercent}%` } as CSSProperties}
            className={`mx-auto flex w-full min-h-0 grow flex-col lg:flex-row ${isDragging ? 'select-none' : ''}`}>
            <div className='flex h-11 shrink-0 items-center gap-2 border-b border-gray-200 px-2 dark:border-zinc-800 lg:hidden'>
                <p className='min-w-0 flex-1 truncate pl-1 text-sm font-medium text-zinc-700 dark:text-zinc-200' title={title}>
                    {title}
                </p>
                <div className='flex shrink-0 rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800/80'>
                    {VIEWS.map(({ name, label, Icon }) => (
                        <button
                            key={name}
                            type='button'
                            aria-pressed={tab === name}
                            aria-label={`Show the ${name}`}
                            title={label}
                            onClick={() => setTab(name)}
                            className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                                tab === name
                                    ? 'bg-white text-blue-600 shadow-sm dark:bg-zinc-950 dark:text-blue-400'
                                    : 'text-zinc-500 dark:text-zinc-400'
                            }`}>
                            <Icon className='h-4 w-4' />
                            <span className='hidden min-[400px]:inline'>{label}</span>
                        </button>
                    ))}
                </div>
                <div ref={setToolsSlot} className='flex shrink-0 items-center empty:hidden' />
            </div>

            {/* both stay on the page when hidden, so switching tabs loses nothing */}
            <div className={`min-w-0 flex-1 ${isDocumentHidden ? 'lg:hidden' : 'lg:block'} ${tab === 'document' ? '' : 'hidden'}`}>{left}</div>

            <div
                role='separator'
                aria-orientation='vertical'
                aria-label='Resize document and chat'
                aria-valuenow={Math.round(chatPercent)}
                tabIndex={0}
                title='Drag to resize. Double-click to reset.'
                onPointerDown={(e) => {
                    if (isDocumentHidden) return
                    e.preventDefault()
                    e.currentTarget.setPointerCapture(e.pointerId)
                    setIsDragging(true)
                }}
                onPointerMove={handlePointerMove}
                onLostPointerCapture={() => setIsDragging(false)}
                onDoubleClick={() => { if (!isDocumentHidden) resize(DEFAULT_CHAT_PERCENT) }}
                onKeyDown={handleKeyDown}
                className={`group relative hidden w-2 shrink-0 touch-none ${isDocumentHidden ? '' : 'cursor-col-resize'} items-center justify-center border-x border-gray-200 dark:border-zinc-800 hover:bg-blue-100 dark:hover:bg-blue-950 focus-visible:bg-blue-100 dark:focus-visible:bg-blue-950 focus-visible:outline-none lg:flex ${
                    isDragging ? 'bg-blue-100 dark:bg-blue-950' : 'bg-gray-50 dark:bg-zinc-950'
                }`}>
                <span className={`h-10 w-1 rounded-full bg-zinc-300 dark:bg-zinc-600 group-hover:bg-blue-500 ${isDocumentHidden ? 'hidden' : ''}`} />
                <button
                    type='button'
                    // not the start of a drag
                    onPointerDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onClick={() => showDocument(isDocumentHidden)}
                    aria-label={isDocumentHidden ? 'Open the document panel' : 'Fold away the document panel'}
                    title={isDocumentHidden ? 'Show the document' : 'Hide the document'}
                    className={`absolute top-3 z-30 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-600 shadow-sm hover:border-blue-500 hover:text-blue-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-blue-400 ${isDocumentHidden ? 'left-1' : 'left-1/2 -translate-x-1/2'}`}>
                    {isDocumentHidden ? <PanelLeftOpen className='h-4 w-4' /> : <PanelLeftClose className='h-4 w-4' />}
                </button>
            </div>

            <div
                className={`min-h-0 flex-1 lg:block ${isDocumentHidden ? '' : 'lg:w-[var(--chat-width)] lg:flex-none lg:shrink-0'} ${tab === 'chat' ? '' : 'hidden'}`}>
                {/* alone on a wide screen, the chat keeps lines short enough to read */}
                <div className={`h-full ${isDocumentHidden ? 'lg:mx-auto lg:max-w-4xl' : ''}`}>{right}</div>
            </div>
        </div>
        </ChatToolsSlot.Provider>
        </PageJumpContext.Provider>
    )
}

export default SplitPane
