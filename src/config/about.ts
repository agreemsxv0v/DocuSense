// The text of the "Behind DocuSense" page. src/app/about/about.test.ts checks the technologies against package.json.

export const GITHUB_PROFILE = 'https://github.com/agreemsxv0v'
export const LINKEDIN_PROFILE = 'https://www.linkedin.com/in/agreem-saini-94a733235/'
export const LEETCODE_PROFILE = 'https://leetcode.com/u/agreemsxv0v/'
export const GITHUB_REPO = 'https://github.com/agreemsxv0v/DocuSense'

/** Other things I built, shown under "Other projects" */
export const OTHER_PROJECTS: { name: string; url: string; description: string }[] = [
  {
    name: 'Archidraw',
    url: 'https://archidraw-red.vercel.app/',
    description: 'Draw architecture diagrams, mark up images and PDFs, and keep it all in pages.',
  },
]

/** The resume link is set per deployment. Anything missing or not https is left out. */
export const profileLinks = (resume = process.env.NEXT_PUBLIC_RESUME_URL) => {
  const ok = (url?: string) => (url && /^https:\/\/\S+$/.test(url.trim()) ? url.trim() : null)
  return { resume: ok(resume) }
}

export const CREATOR = {
  name: 'Agreem Saini',
  title: 'Software Engineer',
  intro:
    'Backend engineer focused on retrieval and distributed systems. DocuSense is a document question-answering system I designed and built end to end: search that finds the right passage, and answers you can check against the file.',
}

export const ABOUT =
  'DocuSense lets you chat with your documents. Small files are read whole, and large ones are searched, so only the parts that matter reach the model. Answers can quote the document, so you can check them against the file.'

// `package` is the name in package.json, so a test can prove the technology is really a dependency
export const STACK: { name: string; package?: string }[] = [
  { name: 'Next.js', package: 'next' },
  { name: 'React', package: 'react' },
  { name: 'TypeScript', package: 'typescript' },
  { name: 'Tailwind CSS', package: 'tailwindcss' },
  { name: 'tRPC', package: '@trpc/server' },
  { name: 'Prisma', package: 'prisma' },
  { name: 'PostgreSQL (Neon)', package: '@prisma/client' },
  { name: 'Pinecone', package: '@pinecone-database/pinecone' },
  { name: 'Google Gemini' },
  { name: 'Kinde', package: '@kinde-oss/kinde-auth-nextjs' },
  { name: 'UploadThing', package: 'uploadthing' },
  { name: 'Cloudflare R2', package: 'aws4fetch' },
  { name: 'Vercel' },
]
