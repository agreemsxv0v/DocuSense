// @vitest-environment node
// What can be uploaded: the list, the upload box and the messages must agree.

import { describe, expect, it } from 'vitest'
import { FILE_ACCEPT, getExtension, IMAGE_TYPES, isImageExtension, SUPPORTED_EXTENSIONS, SUPPORTED_TYPES_TEXT } from './documents'

describe('the file types', () => {
  it('lets the upload box offer every supported type, and nothing more', () => {
    const offered = Object.values(FILE_ACCEPT).flat().map((ext) => ext.slice(1)).sort()
    expect(offered).toEqual([...SUPPORTED_EXTENSIONS].sort())
  })

  it('takes pictures, whatever the case of the name', () => {
    for (const name of ['a.jpg', 'b.JPEG', 'c.png', 'd.WebP']) expect(isImageExtension(getExtension(name)), name).toBe(true)
    for (const name of ['a.pdf', 'b.docx', 'c.txt', 'd.csv', 'e.xlsx']) expect(isImageExtension(getExtension(name)), name).toBe(false)
  })

  it('refuses other pictures and files', () => {
    for (const name of ['a.gif', 'b.heic', 'c.svg', 'd.bmp', 'e.tiff', 'f.mp4', 'noextension']) expect(getExtension(name), name).toBeNull()
  })

  it('gives each picture the type it is sent with', () => {
    expect(IMAGE_TYPES).toEqual({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' })
  })

  it('names every type in the messages', () => {
    for (const ext of ['PDF', 'DOCX', 'TXT', 'CSV', 'XLSX', 'JPG', 'PNG', 'WEBP']) expect(SUPPORTED_TYPES_TEXT).toContain(ext)
  })
})
