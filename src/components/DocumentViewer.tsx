'use client'

import { useEffect, useState } from 'react'
import DOMPurify from 'dompurify'
import { Loader2, Table2 } from 'lucide-react'

import Linkify from './Linkify'
import {
  FileExtension,
  IMAGE_TYPES,
  Sheet,
  docxToHtml,
  isImageExtension,
  readSheets,
} from '@/lib/documents'

const MAX_ROWS = 500

type Content =
  | { type: 'text'; text: string }
  | { type: 'html'; html: string }
  | { type: 'sheets'; sheets: Sheet[] }
  | { type: 'image'; src: string }

/** Cleans Word HTML and makes its web links open in a new tab. */
const prepareHtml = (html: string) => {
  const body = DOMPurify.sanitize(html, { RETURN_DOM: true }) as HTMLElement
  body.querySelectorAll('a[href]').forEach((link) => {
    // links to a place inside the document stay in this tab
    if (link.getAttribute('href')!.startsWith('#')) return
    link.setAttribute('target', '_blank')
    link.setAttribute('rel', 'noopener noreferrer')
  })
  return body.innerHTML
}

const loadContent = async (
  url: string,
  extension: Exclude<FileExtension, 'pdf'>
): Promise<Content> => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Download failed (${response.status})`)
  const blob = await response.blob()

  if (extension === 'txt') return { type: 'text', text: await blob.text() }

  // the site sends every file as plain bytes, so the picture is given its type here
  if (isImageExtension(extension)) {
    return { type: 'image', src: URL.createObjectURL(new Blob([blob], { type: IMAGE_TYPES[extension] })) }
  }

  if (extension === 'docx') {
    return { type: 'html', html: prepareHtml(await docxToHtml(blob)) }
  }

  return { type: 'sheets', sheets: await readSheets(blob, extension) }
}

const SheetTable = ({ sheets }: { sheets: Sheet[] }) => {
  const [active, setActive] = useState(0)
  const rows = sheets[active]?.rows ?? []

  return (
    <div>
      {sheets.length > 1 ? (
        <div className='mb-3 inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 p-1'>
          {sheets.map((sheet, i) => {
            const isActive = i === active
            return (
              <button
                key={sheet.name}
                type='button'
                aria-pressed={isActive}
                onClick={() => setActive(i)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold tracking-wide transition ${
                  isActive
                    ? 'bg-white dark:bg-zinc-900 text-blue-600 shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:bg-white/60 dark:hover:bg-zinc-800/60 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}>
                <Table2 className='h-3.5 w-3.5' />
                {sheet.name}
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    isActive ? 'bg-blue-50 dark:bg-blue-950 text-blue-600' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                  }`}>
                  {/* the first row holds the column titles */}
                  {Math.max(sheet.rows.length - 1, 0)}
                </span>
              </button>
            )
          })}
        </div>
      ) : null}

      <table className='border-collapse text-sm'>
        <tbody>
          {rows.slice(0, MAX_ROWS).map((row, i) => (
            <tr key={i} className={i === 0 ? 'bg-zinc-100 dark:bg-zinc-800 font-medium' : ''}>
              {row.map((cell, j) => (
                <td
                  key={j}
                  title={cell}
                  className='max-w-[16rem] truncate border border-zinc-200 dark:border-zinc-800 px-2 py-1'>
                  <Linkify text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {rows.length > MAX_ROWS ? (
        <p className='pt-3 text-sm text-zinc-500 dark:text-zinc-400'>
          Showing the first {MAX_ROWS} of {rows.length} rows.
        </p>
      ) : null}
    </div>
  )
}

/** Fits the picture to the pane; a tap shows it at full size, to read small print. */
const Picture = ({ src }: { src: string }) => {
  const [isFull, setIsFull] = useState(false)
  return (
    <button
      type='button'
      onClick={() => setIsFull((full) => !full)}
      aria-label={isFull ? 'Fit the picture to the screen' : 'Show the picture at full size'}
      className={`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        isFull ? 'block cursor-zoom-out' : 'flex h-full w-full cursor-zoom-in items-start justify-center'
      }`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a local copy of the user's own file */}
      <img
        src={src}
        alt='The uploaded picture'
        className={isFull ? 'max-w-none' : 'max-h-full max-w-full'}
      />
    </button>
  )
}

const DocumentViewer = ({
  url,
  extension,
}: {
  url: string
  extension: Exclude<FileExtension, 'pdf'>
}) => {
  const [content, setContent] = useState<Content | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    let picture: string | null = null

    loadContent(url, extension)
      .then((result) => {
        if (result.type === 'image') picture = result.src
        if (cancelled) {
          if (picture) URL.revokeObjectURL(picture)
          return
        }
        setContent(result)
      })
      .catch((e: Error) => !cancelled && setError(e.message))

    return () => {
      cancelled = true
      // the copy of the picture is let go with the viewer
      if (picture) URL.revokeObjectURL(picture)
    }
  }, [url, extension])

  return (
    <div className='w-full min-w-0 bg-white dark:bg-zinc-900 rounded-md shadow h-[calc(100dvh-7.75rem-var(--tabs,0px))] lg:h-[calc(100dvh-7rem-var(--tabs,0px))] overflow-auto p-4'>
      {error ? (
        <p className='text-sm text-red-600'>Couldn&apos;t open this file: {error}</p>
      ) : !content ? (
        <div className='flex justify-center py-24'>
          <Loader2 className='h-6 w-6 animate-spin' />
        </div>
      ) : content.type === 'text' ? (
        <pre className='whitespace-pre-wrap break-words text-sm'>
          <Linkify text={content.text} />
        </pre>
      ) : content.type === 'html' ? (
        <div
          className='prose dark:prose-invert max-w-none'
          dangerouslySetInnerHTML={{ __html: content.html }}
        />
      ) : content.type === 'image' ? (
        <Picture src={content.src} />
      ) : (
        <SheetTable sheets={content.sheets} />
      )}
    </div>
  )
}

export default DocumentViewer
