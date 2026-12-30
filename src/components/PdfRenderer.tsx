"use client"

import { ChevronDown, ChevronUp, Contrast, Loader2, RotateCw, Search } from "lucide-react";
import { Document, Page, pdfjs } from "react-pdf"

import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import { useToast } from "./ui/use-toast";

import { useDebouncedValue, useElementSize } from '@mantine/hooks'
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useForm } from 'react-hook-form'
import { z } from "zod";

import SimpleBar from 'simplebar-react'

import { zodResolver } from '@hookform/resolvers/zod'
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "./ui/dropdown-menu";
import { DropdownMenuTrigger } from "@radix-ui/react-dropdown-menu";
import PdfFullscreen from "./PdfFullscreen";
import { PageJumpContext } from "./PageJump";
import { nameInQuote } from "@/lib/quotes";
import { findQuotePieces } from "@/lib/highlight";

pdfjs.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.js`

const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5]

interface PdfRendererProps {
    url: string
    /** needed only where several files can be shown */
    fileName?: string
}

// how far outside the visible area pages are still drawn
const DRAW_AHEAD = '600px 0px'

/**
 * Keeps the page's place in the list, but draws it only when it is nearly in view:
 * drawing every page of a long file uses more memory than phones allow.
 */
const LazyPage = ({ scroller, pageNumber, width, height, children }: {
    scroller: Element
    pageNumber: number
    width: number
    height: number
    children: ReactNode
}) => {
    const ref = useRef<HTMLDivElement>(null)
    const [isNear, setIsNear] = useState(false)

    useEffect(() => {
        const observer = new IntersectionObserver(
            (entries) => setIsNear(entries[entries.length - 1]!.isIntersecting),
            { root: scroller, rootMargin: DRAW_AHEAD }
        )
        observer.observe(ref.current!)
        return () => observer.disconnect()
    }, [scroller])

    return (
        <div ref={ref} data-page={pageNumber} className='mx-auto mb-2 overflow-hidden' style={{ width, height }}>
            {isNear ? children : null}
        </div>
    )
}

const Spinner = () => (
    <div className='flex justify-center'>
        <Loader2 className='my-24 h-6 w-6 animate-spin' />
    </div>
)

const PdfRenderer = ({ url, fileName }: PdfRendererProps) => {

    const { toast } = useToast()

    // height divided by width, and the built-in turn, of every page
    const [pages, setPages] = useState<{ ratio: number; rotate: number }[]>([])
    const numPages = pages.length || undefined
    const [scroller, setScroller] = useState<HTMLElement | null>(null)
    const [currPage, setCurrPage] = useState<number>(1)
    const [scale, setScale] = useState<number>(1)
    const [rotation, setRotation] = useState<number>(0)

    const [originalColours, setOriginalColours] = useState(false)

    const CustomPageValidator = z.object({
        page: z
            .string()
            .refine(
                (num) => Number(num) > 0 && Number(num) <= numPages!
            ),
    })

    type TCustomPageValidator = z.infer<typeof CustomPageValidator>

    const {
        register,
        handleSubmit,
        formState: { errors },
        setValue,
    } = useForm<TCustomPageValidator>({
        defaultValues: {
            page: '1',
        },
        resolver: zodResolver(CustomPageValidator),
    })

    const { width, ref } = useElementSize()
    const [pageWidth] = useDebouncedValue(width, 150)

    // the page being read, kept for after a zoom or turn
    const currPageRef = useRef(1)

    const showPageNumber = useCallback((page: number) => {
        currPageRef.current = page
        setCurrPage(page)
        setValue('page', String(page))
    }, [setValue])

    const scrollToPage = useCallback((page: number) => {
        const target = scroller?.querySelector(`[data-page="${page}"]`)
        if (!scroller || !target) return
        scroller.scrollTop += target.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    }, [scroller])

    // the page number follows the scrolling
    useEffect(() => {
        if (!scroller) return

        const handleScroll = () => {
            const { top } = scroller.getBoundingClientRect()
            const all = Array.from(scroller.querySelectorAll('[data-page]'))
            if (!all.length || !scroller.clientHeight) return

            const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
            const passed = all.filter((page) => page.getBoundingClientRect().top - top <= scroller.clientHeight / 3)
            showPageNumber(atEnd && scroller.scrollTop > 0 ? all.length : Math.max(passed.length, 1))
        }

        scroller.addEventListener('scroll', handleScroll, { passive: true })
        return () => scroller.removeEventListener('scroll', handleScroll)
    }, [scroller, showPageNumber])

    // stay on the same page when the pages change size, or the hidden tab is shown again
    useLayoutEffect(() => {
        if (pageWidth) scrollToPage(currPageRef.current)
    }, [pageWidth, scale, rotation, pages, scrollToPage])

    const goToPage = (page: number) => {
        showPageNumber(page)
        scrollToPage(page)
    }

    // the quote last clicked, highlighted until another one is
    const highlight = useRef<{ page: number; quote: string; needsScroll: boolean } | null>(null)

    // also run each time a page's text is drawn, as pages come and go while scrolling
    const paintHighlight = useCallback(() => {
        if (!scroller) return
        scroller.querySelectorAll('.quote-highlight').forEach((piece) => piece.classList.remove('quote-highlight'))
        const wanted = highlight.current
        if (!wanted) return

        const pieces = Array.from(
            scroller.querySelectorAll(`[data-page="${wanted.page}"] .textLayer span:not(.markedContent)`)
        )
        const found = findQuotePieces(pieces.map((piece) => piece.textContent ?? ''), wanted.quote)
        found.forEach((i) => pieces[i]!.classList.add('quote-highlight'))

        // once, bring the words up from further down the page
        const first = pieces[found[0] ?? -1]
        if (first && wanted.needsScroll) {
            wanted.needsScroll = false
            const offset = first.getBoundingClientRect().top - scroller.getBoundingClientRect().top
            scroller.scrollTop += offset - scroller.clientHeight / 3
        }
    }, [scroller])

    // a quote in the chat was clicked. This waits until the file has loaded and
    // the viewer is on screen, which on a phone is a moment after the tab changes.
    const { request, done } = useContext(PageJumpContext)
    useEffect(() => {
        if (!request || !numPages || !scroller || !width || !pageWidth) return
        if (request.fileName && (!fileName || nameInQuote(fileName) !== request.fileName)) return
        const page = Math.min(Math.max(request.page, 1), numPages)
        showPageNumber(page)
        scrollToPage(page)
        highlight.current = request.quote ? { page, quote: request.quote, needsScroll: true } : null
        // for a page already drawn; otherwise it happens when its text appears
        paintHighlight()
        done()
    }, [request, numPages, scroller, width, pageWidth, fileName, showPageNumber, scrollToPage, paintHighlight, done])

    const handlePageSubmit = ({
        page,
    }: TCustomPageValidator) => goToPage(Number(page))

    return (
        <div className='w-full min-w-0 bg-white dark:bg-zinc-900 rounded-md shadow flex flex-col items-center'>
            <div className='h-10 w-full border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between px-2'>
                <div className='flex items-center gap-0.5 sm:gap-1.5'>
                    <Button
                        disabled={currPage <= 1}
                        onClick={() => goToPage(Math.max(currPage - 1, 1))}
                        variant='ghost'
                        aria-label='previous page'
                        className='h-8 px-2 sm:px-3'>
                        <ChevronUp className='h-4 w-4' />
                    </Button>

                    <div className="flex items-center gap-1.5">
                        <Input
                            {...register('page')}
                            className={cn(
                                'w-10 h-7 px-1 text-center focus-visible:ring-1 focus-visible:ring-offset-0',
                                errors.page && 'focus-visible:ring-red-500'
                            )}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    handleSubmit(handlePageSubmit)()
                                }
                            }}
                        />
                        <p className="text-zinc-700 dark:text-zinc-300 text-sm space-x-1">
                            <span>/</span>
                            <span>{numPages ?? " X"}</span>
                        </p>
                    </div>

                    <Button
                        disabled={numPages === undefined || currPage === numPages}
                        onClick={() => goToPage(Math.min(currPage + 1, numPages!))}
                        variant='ghost'
                        aria-label='next page'
                        className='h-8 px-2 sm:px-3'>
                        <ChevronDown className='h-4 w-4' />
                    </Button>

                </div>

                <div className="flex items-center sm:gap-2">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                className='h-8 gap-1.5 px-2 sm:px-3'
                                aria-label='zoom'
                                variant='ghost'>
                                <Search className='hidden h-4 w-4 sm:block' />
                                {scale * 100}%
                                <ChevronDown className='h-3 w-3 opacity-50' />
                            </Button>
                        </DropdownMenuTrigger>

                        <DropdownMenuContent>
                            {ZOOM_LEVELS.map((level) => (
                                <DropdownMenuItem
                                    key={level}
                                    onSelect={() => setScale(level)}>
                                    {level * 100}%
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>

                    <Button
                        onClick={() => setRotation((prev) => prev + 90)}
                        variant='ghost'
                        aria-label='rotate 90 degrees'
                        className='h-8 px-2 sm:px-3'>
                        <RotateCw className='h-4 w-4' />
                    </Button>

                    <Button
                        onClick={() => setOriginalColours((prev) => !prev)}
                        variant='ghost'
                        className='hidden h-8 px-2 dark:inline-flex sm:px-3'
                        aria-pressed={originalColours}
                        aria-label='original page colours'
                        title={originalColours ? 'Darken pages' : 'Show original colours'}>
                        <Contrast className='h-4 w-4' />
                    </Button>

                    <PdfFullscreen fileUrl={url} darkPages={!originalColours} />
                </div>
            </div>

            <div className='flex-1 w-full min-w-0 max-h-[100dvh]'>
                <SimpleBar autoHide={false} scrollableNodeProps={{ ref: setScroller }} className="max-h-[calc(100dvh-10.25rem-var(--tabs,0px))] lg:max-h-[calc(100dvh-9rem-var(--tabs,0px))]">
                    {/* the darker background shows where one page ends and the next begins */}
                    <div ref={ref} className={cn('bg-zinc-300 dark:bg-zinc-700', !originalColours && 'pdf-dark')}>
                        <Document
                            externalLinkTarget='_blank'
                            externalLinkRel='noopener noreferrer'
                            loading={<Spinner />}
                            onLoadError={() => {
                                toast({
                                    title: 'Error loading PDF',
                                    description: 'Please try again later',
                                    variant: 'destructive',
                                })
                            }}
                            onLoadSuccess={async (pdf) => {
                                // sizes first, so every page has its place before it is drawn
                                setPages(await Promise.all(
                                    Array.from({ length: pdf.numPages }, async (_, i) => {
                                        const page = await pdf.getPage(i + 1)
                                        const { width, height } = page.getViewport({ scale: 1 })
                                        return { ratio: height / width, rotate: page.rotate }
                                    })
                                ))
                            }}
                            // links inside the file, such as a table of contents
                            onItemClick={({ pageNumber }) => goToPage(pageNumber)}
                            file={url}>
                            {!pages.length ? <Spinner /> : null}
                            {scroller && pageWidth ? pages.map(({ ratio, rotate }, i) => {
                                const width = pageWidth * scale
                                const isSideways = rotation % 180 !== 0
                                return (
                                    <LazyPage
                                        key={i}
                                        scroller={scroller}
                                        pageNumber={i + 1}
                                        width={width}
                                        height={width * (isSideways ? 1 / ratio : ratio)}>
                                        <Page
                                            pageNumber={i + 1}
                                            width={pageWidth}
                                            scale={scale}
                                            rotate={rotate + rotation}
                                            loading={<Spinner />}
                                            onRenderTextLayerSuccess={paintHighlight}
                                        />
                                    </LazyPage>
                                )
                            }) : null}
                        </Document>
                    </div>
                </SimpleBar>
            </div>
        </div>
    )
}
export default PdfRenderer