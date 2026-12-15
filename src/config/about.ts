// The text of the "Behind DocuSense" page. Every claim here is about the code as it is, or a result
// that was measured; src/app/about/about.test.ts checks the technologies against package.json.

export const GITHUB_PROFILE = 'https://github.com/agreemsxv0v'
export const GITHUB_REPO = 'https://github.com/agreemsxv0v/DocuSense'
export const LIVE_APP = 'https://docusense-alpha.vercel.app/chat'

/** Links that are set per deployment. Anything missing or not https is left out. */
export const profileLinks = (
  linkedin = process.env.NEXT_PUBLIC_LINKEDIN_URL,
  resume = process.env.NEXT_PUBLIC_RESUME_URL
) => {
  const ok = (url?: string) => (url && /^https:\/\/\S+$/.test(url.trim()) ? url.trim() : null)
  return { linkedin: ok(linkedin), resume: ok(resume) }
}

export const CREATOR = {
  name: 'Agreem Saini',
  title: 'Associate Software Engineer',
  intro:
    'I like backend engineering, distributed systems and GenAI, and DocuSense is where I put them together: a retrieval system I designed, built, measured and put online.',
  interests: ['Backend engineering', 'Distributed systems', 'AI and GenAI'],
}

export const WHY = {
  problem: [
    'Finding one number in a long report, manual or contract means reading it, or searching for the exact words and hoping they match.',
    'A chat model cannot simply be given a large file: it may not fit, and when the answer is not in what it was given, it may make one up.',
  ],
  solution:
    'DocuSense reads small files whole and searches large ones (retrieval-augmented generation, RAG). Only the parts that matter reach the model, and every answer can quote the document, so the quote can be checked against the file.',
}

export type Stage = { title: string; does: string; tech: string }

/** The path of a file, from upload to a stored, searchable form. */
export const INDEXING: Stage[] = [
  { title: 'Upload', does: 'The file is stored and recorded.', tech: 'UploadThing, Prisma, PostgreSQL' },
  {
    title: 'Parsing',
    does: 'Text is read page by page; table cells stay apart; scanned pages are read once by Gemini.',
    tech: 'pdf.js, mammoth, PapaParse, read-excel-file',
  },
  {
    title: 'Structure-aware chunking',
    does: 'Pieces of about 2,000 characters (200 overlap) that carry their heading path; table rows keep their column titles.',
    tech: 'Own splitter, LangChain Document type',
  },
  { title: 'Embeddings', does: 'Each piece becomes a 768-number vector.', tech: 'Gemini Embedding 001' },
  {
    title: 'Vector storage',
    does: 'One namespace per file and chunking version, so old and new pieces are never mixed.',
    tech: 'Pinecone',
  },
]

/** The path of a question, from typing to a checked answer. */
export const QUERY: Stage[] = [
  {
    title: 'Semantic and keyword retrieval',
    does: 'The 8 closest pieces by meaning, plus up to 3 more found only by their words. Pieces with the codes typed in the question come first.',
    tech: 'Pinecone, own keyword scoring',
  },
  {
    title: 'Context preparation',
    does: 'Passages are labelled with their page and file. Files under 20,000 characters are sent whole.',
    tech: 'Own code',
  },
  {
    title: 'Answer generation',
    does: 'A fast model by default, a stronger one on request, and a backup when a limit is reached. Quotes are checked against the file.',
    tech: 'Gemini',
  },
]

export type TechGroup = { label: string; items: { name: string; package?: string }[] }

// `package` is the name in package.json, so a test can prove the technology is really a dependency
export const STACK: TechGroup[] = [
  { label: 'Frontend', items: [{ name: 'Next.js 15', package: 'next' }, { name: 'React', package: 'react' }, { name: 'TypeScript', package: 'typescript' }, { name: 'Tailwind CSS', package: 'tailwindcss' }] },
  { label: 'Backend and API', items: [{ name: 'Next.js route handlers (streamed answers)', package: 'next' }, { name: 'tRPC', package: '@trpc/server' }, { name: 'Zod', package: 'zod' }] },
  { label: 'AI and LLM', items: [{ name: 'Google Gemini: fast, smart and backup models' }, { name: 'Gemini Embedding 001, 768 dimensions' }, { name: 'Gemini for scanned pages (OCR)' }] },
  { label: 'RAG', items: [{ name: 'LangChain, for its Document type only', package: 'langchain' }, { name: 'Own structure-aware chunking, hybrid search and quote checking' }] },
  { label: 'Vector database', items: [{ name: 'Pinecone', package: '@pinecone-database/pinecone' }] },
  { label: 'Database', items: [{ name: 'PostgreSQL (Neon)', package: '@prisma/client' }, { name: 'Prisma', package: 'prisma' }] },
  { label: 'Auth and files', items: [{ name: 'Kinde', package: '@kinde-oss/kinde-auth-nextjs' }, { name: 'UploadThing', package: 'uploadthing' }] },
  { label: 'File parsing', items: [{ name: 'pdf.js (through pdf-parse)', package: 'pdf-parse' }, { name: 'mammoth', package: 'mammoth' }, { name: 'PapaParse', package: 'papaparse' }, { name: 'read-excel-file', package: 'read-excel-file' }] },
  { label: 'Testing and hosting', items: [{ name: 'Vitest', package: 'vitest' }, { name: 'Vercel' }] },
]

export type Challenge = { title: string; problem: string; hard: string; approach: string; result: string }

export const CHALLENGES: Challenge[] = [
  {
    title: 'Large documents',
    problem: 'A large file takes a while to index, and nobody wants to wait for that before the first question.',
    hard: 'Indexing needs a call to the embedding service for every piece, and waiting for all of them makes the upload slow.',
    approach:
      'Files under 20,000 characters are read whole. Larger files are searched. For a file over 80,000 characters, the first part is indexed during the upload and the rest after the first answer; until then the whole text is read.',
    result:
      'On the live site, a 104,060-character test file had 40 of its 60 pieces indexed at upload. The rest followed the first answer: from an emptied index, all 60 were back in about 40 seconds, identical to the expected pieces, with no duplicates.',
  },
  {
    title: 'Structure-aware chunking',
    problem: 'Cutting text every N characters separates a passage from the heading that gives it meaning.',
    hard: 'Headings come in many forms: font sizes in PDFs, styles in Word, numbering, capital letters, markdown.',
    approach:
      'A splitter finds the headings and writes the path ("Section: A > B") at the start of each piece, keeps the parent heading, and keeps table rows together with their column titles, across page breaks too.',
    result:
      'On the 6 questions about Word files, the answer was among the passages found for 25% of the questions that were searched before the Word heading fix (2 of 6 were read whole instead) and 100% after it (1 of 6 read whole). Chunk size and overlap were not changed.',
  },
  {
    title: 'Exact codes, identifiers and numbers',
    problem: 'Searching by meaning is weak on a name like "KY-55" or a fault code like "E-37".',
    hard: 'PDF text from a table had no space between cells, so a row read "KY-55315 kg": the name could not be found, and values ran together.',
    approach:
      'Table cells are now separated by " | ", the column titles repeat on every page, and pieces that contain the codes typed in the question are placed first.',
    result:
      'Once searched, the KY-55 maximum-load question went from rank 7 to rank 2 after the table fix and to rank 1 after the code ordering. Fault E-37 on the HX-200 went from rank 3 to 4 after the table fix, and to rank 1 after the code ordering.',
  },
  {
    title: 'Semantic plus keyword search',
    problem: 'Each search alone misses something: meaning misses exact words, words miss paraphrases.',
    hard: 'Adding keyword results must never push out a good passage found by meaning.',
    approach:
      'Both run. Every passage found by meaning is kept, and up to 3 found only by their words are added. A passage found by both is marked as strong.',
    result:
      'Across the 82 retrieval questions, scored on those that were searched (75 before, 80 now; the rest were read whole): the answer was among the passages for 93% before and 100% now; ranked in the top 3 for 83% before and 95% now.',
  },
  {
    title: 'Measuring quality',
    problem: 'Without numbers, every change is a guess.',
    hard: 'Retrieval can be tested for free with saved embeddings, but answers need the model and use the daily limit.',
    approach:
      'Three checks: 82 retrieval questions (the original 30 kept as a regression set, with a baseline file that is never edited), 48 answer questions with verified quotes, and 8 questions the document cannot answer.',
    result:
      'The full answer check passed 48 of 48, with all 48 quotes found in the document. The 8 unanswerable questions got honest "not in the document" answers.',
  },
  {
    title: 'Latency and model fallback',
    problem: 'Free model limits are per minute and per day, and a limit can arrive in the middle of a chat.',
    hard: 'A failed answer is worse than a slower one.',
    approach: 'A fast model answers by default. When it reports a limit, a backup model answers, and daily use is counted.',
    result:
      'In the full 48-question run, one answer reached a limit on the fast model, fell back to the backup, and passed. In a live test, the four questions took between 2 and 10 seconds each (single measurements, not an average).',
  },
]

export const VALIDATION = {
  results: [
    { value: '82', label: 'retrieval questions', note: 'scored on the 80 that were searched (2 read whole): answer among the passages 100%; top 3 95%; ranked first 84%' },
    { value: '48 / 48', label: 'answer questions passed', note: '48 quotes found in the document, none missing' },
    { value: '8 / 8', label: 'honest "not in the document"', note: 'for questions the file cannot answer' },
    { value: '458', label: 'automated tests', note: 'passing on the current code' },
  ],
  live: [
    'A 104,060-character file uploaded on the live site: 40 of 60 pieces indexed at upload.',
    'Two questions answered correctly by search, with the right passage ranked first of 8.',
    'After deleting the file’s index entries, a question was answered by reading the whole file, and the 60 pieces came back.',
    'Stored pieces compared with the expected pieces: identical, 0 duplicates, no entries from older versions.',
    'The cleanup removed only that file’s entries: the index was empty afterwards.',
  ],
  limits: [
    'The test documents are synthetic and were made for these tests. They are not a sample of real-world files.',
    'Ranking is weaker on questions that span several sections (top 3: 71%, 7 searched questions) and on numbers without a code (top 3: 75%, 8 questions).',
    'Tables in Word files are read one cell to a line, and an empty cell in a PDF table is not marked. Both are known and not fixed.',
    'Two large-manual questions are skipped by default because they use a lot of the daily limit.',
  ],
}
