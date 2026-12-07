'use client'

import { useEffect, useState } from 'react'
import DOMPurify from 'dompurify'
import { Loader2 } from 'lucide-react'

import {
  FileExtension,
  Sheet,
  docxToHtml,
  readSheets,
} from '@/lib/documents'
import { Button } from './ui/button'

const MAX_ROWS = 500

type Content =
  | { type: 'text'; text: string }
  | { type: 'html'; html: string }
  | { type: 'sheets'; sheets: Sheet[] }

const loadContent = async (
  url: string,
  extension: Exclude<FileExtension, 'pdf'>
): Promise<Content> => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Download failed (${response.status})`)
  const blob = await response.blob()

  if (extension === 'txt') return { type: 'text', text: await blob.text() }

  if (extension === 'docx') {
    return { type: 'html', html: DOMPurify.sanitize(await docxToHtml(blob)) }
  }

  return { type: 'sheets', sheets: await readSheets(blob, extension) }
}

const SheetTable = ({ sheets }: { sheets: Sheet[] }) => {
  const [active, setActive] = useState(0)
  const rows = sheets[active]?.rows ?? []

  return (
    <div>
      {sheets.length > 1 ? (
        <div className='mb-3 flex flex-wrap gap-2'>
          {sheets.map((sheet, i) => (
            <Button
              key={sheet.name}
              size='sm'
              variant={i === active ? 'default' : 'secondary'}
              onClick={() => setActive(i)}>
              {sheet.name}
            </Button>
          ))}
        </div>
      ) : null}

      <table className='border-collapse text-sm'>
        <tbody>
          {rows.slice(0, MAX_ROWS).map((row, i) => (
            <tr key={i} className={i === 0 ? 'bg-zinc-100 font-medium' : ''}>
              {row.map((cell, j) => (
                <td
                  key={j}
                  title={cell}
                  className='max-w-[16rem] truncate border border-zinc-200 px-2 py-1'>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {rows.length > MAX_ROWS ? (
        <p className='pt-3 text-sm text-zinc-500'>
          Showing the first {MAX_ROWS} of {rows.length} rows.
        </p>
      ) : null}
    </div>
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

    loadContent(url, extension)
      .then((result) => !cancelled && setContent(result))
      .catch((e: Error) => !cancelled && setError(e.message))

    return () => {
      cancelled = true
    }
  }, [url, extension])

  return (
    <div className='w-full min-w-0 bg-white rounded-md shadow h-[60vh] lg:h-[calc(100vh-7rem)] overflow-auto p-4'>
      {error ? (
        <p className='text-sm text-red-600'>Couldn&apos;t open this file: {error}</p>
      ) : !content ? (
        <div className='flex justify-center py-24'>
          <Loader2 className='h-6 w-6 animate-spin' />
        </div>
      ) : content.type === 'text' ? (
        <pre className='whitespace-pre-wrap break-words text-sm'>{content.text}</pre>
      ) : content.type === 'html' ? (
        <div
          className='prose max-w-none'
          dangerouslySetInnerHTML={{ __html: content.html }}
        />
      ) : (
        <SheetTable sheets={content.sheets} />
      )}
    </div>
  )
}

export default DocumentViewer
