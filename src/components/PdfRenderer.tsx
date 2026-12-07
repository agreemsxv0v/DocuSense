"use client"

import { ChevronDown, ChevronUp, Contrast, Loader2, RotateCw, Search } from "lucide-react";
import { Document, Page, pdfjs } from "react-pdf"

import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import { useToast } from "./ui/use-toast";

import { useDebouncedValue, useElementSize } from '@mantine/hooks'
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { useState } from "react";

import { useForm } from 'react-hook-form'
import { z } from "zod";

import SimpleBar from 'simplebar-react'

import { zodResolver } from '@hookform/resolvers/zod'
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "./ui/dropdown-menu";
import { DropdownMenuTrigger } from "@radix-ui/react-dropdown-menu";
import PdfFullscreen from "./PdfFullscreen";

pdfjs.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.js`

const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5]

interface PdfRendererProps {
    url: string
}

const PdfRenderer = ({ url }: PdfRendererProps) => {

    const { toast } = useToast()

    const [numPages, setNumPages] = useState<number>()
    const [currPage, setCurrPage] = useState<number>(1)
    const [scale, setScale] = useState<number>(1)
    const [rotation, setRotation] = useState<number>(0)
    const [renderedScale, setRenderedScale] = useState<number | null>(null)

    const [originalColours, setOriginalColours] = useState(false)

    const isLoading = renderedScale !== scale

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

    const handlePageSubmit = ({
        page,
    }: TCustomPageValidator) => {
        setCurrPage(Number(page))
        setValue('page', String(page))
    }

    return (
        <div className='w-full min-w-0 bg-white dark:bg-zinc-900 rounded-md shadow flex flex-col items-center'>
            <div className='h-10 w-full border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between px-2'>
                <div className='flex items-center gap-0.5 sm:gap-1.5'>
                    <Button
                        disabled={currPage <= 1}
                        onClick={() => {
                            setCurrPage((prev) =>
                                prev - 1 > 1 ? prev - 1 : 1
                            )
                            setValue('page', String(currPage - 1))
                        }}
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
                        onClick={() => {
                            setCurrPage((prev) =>
                                prev + 1 > numPages! ? numPages! : prev + 1
                            )
                            setValue('page', String(currPage + 1))
                        }}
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

            <div className='flex-1 w-full min-w-0 max-h-screen'>
                <SimpleBar autoHide={false} className="max-h-[calc(100dvh-10.25rem-var(--tabs,0px))] lg:max-h-[calc(100vh-9rem-var(--tabs,0px))]">
                    <div ref={ref} className={cn(!originalColours && 'pdf-dark')}>
                        <Document
                            externalLinkTarget='_blank'
                            externalLinkRel='noopener noreferrer'
                            loading={
                                <div className='flex justify-center'>
                                    <Loader2 className='my-24 h-6 w-6 animate-spin' />
                                </div>
                            }
                            onLoadError={() => {
                                toast({
                                    title: 'Error loading PDF',
                                    description: 'Please try again later',
                                    variant: 'destructive',
                                })
                            }}
                            onLoadSuccess={({ numPages }) =>
                                setNumPages(numPages)
                            }
                            file={url}
                            className='max-h-full'>
                            {isLoading && renderedScale ? (
                                <Page
                                    className='mx-auto w-fit'
                                    width={pageWidth ? pageWidth : 1}
                                    pageNumber={currPage}
                                    scale={scale}
                                    rotate={rotation}
                                    key={'@' + renderedScale}
                                />
                            ) : null}
                            <Page
                                className={cn('mx-auto w-fit', isLoading ? 'hidden' : '')}
                                width={pageWidth ? pageWidth : 1}
                                pageNumber={currPage}
                                scale={scale}
                                rotate={rotation}
                                key={'@' + scale}
                                loading={
                                    <div className='flex justify-center'>
                                        <Loader2 className='my-24 h-6 w-6 animate-spin' />
                                    </div>
                                }
                                onRenderSuccess={() =>
                                    setRenderedScale(scale)
                                }
                            />
                        </Document>
                    </div>
                </SimpleBar>
            </div>
        </div>
    )
}
export default PdfRenderer