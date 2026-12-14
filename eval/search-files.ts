// The documents of the search tests, made as real files.

import { vi } from 'vitest'

import { handbook, manual } from './search-cases'
import { catalogue, large, notes, styled, unstyled } from './search-hard-cases'
import { indexDocuments, loadDocuments } from '@/lib/indexing'
import { makeDocx } from '@/lib/make-docx'
import { makePdf } from '@/lib/make-pdf'

const DATE = new Date('2026-01-01')

const pdf = (title: string, markdown: string) => async () =>
  Buffer.from(await makePdf({ title, markdown, date: DATE }))
const word = (title: string, markdown: string) => async () =>
  Buffer.from(await (await makeDocx({ title, markdown, date: DATE })).arrayBuffer())

export const DOCS = {
  manual: { name: 'manual.pdf', make: pdf('Sample manual', manual()) },
  handbook: { name: 'handbook.pdf', make: pdf('Sample handbook', handbook()) },
  catalogue: { name: 'catalogue.pdf', make: pdf('Sample catalogue', catalogue()) },
  styled: { name: 'sites.docx', make: word('Depot guide', styled()) },
  unstyled: { name: 'roles.docx', make: word('Role guide', unstyled()) },
  notes: { name: 'vehicles.txt', make: async () => Buffer.from(notes()) },
  large: { name: 'large-manual.pdf', make: pdf('Large manual', large()) },
}
export type DocName = keyof typeof DOCS

export const fileOf = (doc: DocName) => ({
  id: doc,
  name: DOCS[doc].name,
  url: `https://search-test.invalid/${DOCS[doc].name}`,
})

/** Makes the files, serves them to the app and indexes them, as an upload would. */
export const prepareFiles = async (docs: DocName[]) => {
  const real = globalThis.fetch
  const made = new Map<string, Buffer>()
  const read = {} as Record<DocName, { text: string }>

  for (const doc of docs) {
    const bytes = await DOCS[doc].make()
    made.set(fileOf(doc).url, bytes)
    const documents = await loadDocuments(new Blob([bytes]), DOCS[doc].name)
    read[doc] = { text: documents.map((d) => d.pageContent).join('\n') }
    await indexDocuments(doc, documents)
  }

  // the files are not stored anywhere: asking for one gives the bytes made above
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const bytes = made.get(String(input))
    return bytes ? Promise.resolve(new Response(bytes)) : real(input, init)
  })
  return read
}
