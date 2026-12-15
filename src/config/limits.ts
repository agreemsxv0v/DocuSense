// What a file may be, the same for everyone. The size is checked when the file is
// uploaded (src/app/api/uploadthing/core.ts), the rest once it has been read.

export const MAX_UPLOAD_MB = 5
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

export const MAX_PDF_PAGES = 1_000

// A PDF is held to its amount of text as well as its pages, because the text is what has
// to be embedded, and the free embedding tier allows about 1,000 pieces a day (and about
// 60 pieces a minute). 1,500,000 characters is about 800 pieces. Other files keep the
// limit they had.
export const MAX_PDF_CHARS = 1_500_000
export const MAX_TEXT_CHARS = 500_000

export const formatCount = (n: number) => n.toLocaleString('en-US')
