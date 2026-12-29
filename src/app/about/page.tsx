import MaxWidthWrapper from '@/components/MaxWidthWrapper'
import { ABOUT, CREATOR, GITHUB_PROFILE, GITHUB_REPO, LEETCODE_PROFILE, LINKEDIN_PROFILE, OTHER_PROJECTS, profileLinks, STACK } from '@/config/about'
import { constructMetadata } from '@/lib/utils'
import { ArrowUpRight, Code2, FileText, Github, Linkedin, PenTool } from 'lucide-react'
import type { ReactNode } from 'react'

export const metadata = constructMetadata({
  title: 'Behind DocuSense',
  description: 'What DocuSense is, what it is built with, and who built it.',
})

// a link as a card: the icon, the name and an arrow that moves on hover
const LinkCard = ({ href, children, icon }: { href: string; children: ReactNode; icon: ReactNode }) => (
  <a
    href={href}
    target='_blank'
    rel='noopener noreferrer'
    className='group flex items-center gap-3 rounded-xl border bg-white/60 p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-500/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-zinc-900/40'>
    <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400'>
      {icon}
    </span>
    <span className='flex-1 font-medium'>{children}</span>
    <ArrowUpRight className='h-4 w-4 text-zinc-400 transition group-hover:text-blue-600' />
  </a>
)

const Heading = ({ children }: { children: ReactNode }) => (
  <h2 className='text-xs font-semibold uppercase tracking-widest text-zinc-500'>{children}</h2>
)

const Page = () => {
  const { resume } = profileLinks()

  return (
    <MaxWidthWrapper className='mb-24 mt-12 max-w-3xl sm:mt-20'>
      <header className='relative overflow-hidden rounded-2xl border bg-gradient-to-br from-blue-50 via-white to-white p-8 shadow-sm dark:from-blue-500/10 dark:via-zinc-900/40 dark:to-zinc-900/40 sm:p-10'>
        <p className='text-sm font-semibold text-blue-600 dark:text-blue-400'>Behind DocuSense</p>
        <div className='mt-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between sm:gap-6'>
          <h1 className='whitespace-nowrap text-4xl font-bold tracking-tight sm:text-5xl'>{CREATOR.name}</h1>
          <p className='whitespace-nowrap text-zinc-500 sm:translate-y-1 sm:text-right'>{CREATOR.title}</p>
        </div>
        <p className='mt-6 max-w-lg text-lg leading-relaxed text-zinc-700 dark:text-zinc-300'>{CREATOR.intro}</p>
      </header>

      <section className='mt-12'>
        <Heading>What it is</Heading>
        <p className='mt-3 leading-relaxed text-zinc-700 dark:text-zinc-300'>{ABOUT}</p>
      </section>

      <section className='mt-12'>
        <Heading>Built with</Heading>
        <ul className='mt-4 flex flex-wrap gap-2'>
          {STACK.map((item) => (
            <li
              key={item.name}
              className='rounded-full border bg-zinc-50 px-3.5 py-1.5 text-sm text-zinc-700 dark:bg-zinc-900/60 dark:text-zinc-300'>
              {item.name}
            </li>
          ))}
        </ul>
      </section>

      <section className='mt-12'>
        <div className='grid gap-3 sm:grid-cols-2'>
          <LinkCard href={GITHUB_REPO} icon={<Github className='h-5 w-5' />}>
            Source code
          </LinkCard>
          <LinkCard href={GITHUB_PROFILE} icon={<Github className='h-5 w-5' />}>
            GitHub
          </LinkCard>
          <LinkCard href={LINKEDIN_PROFILE} icon={<Linkedin className='h-5 w-5' />}>
            LinkedIn
          </LinkCard>
          <LinkCard href={LEETCODE_PROFILE} icon={<Code2 className='h-5 w-5' />}>
            LeetCode
          </LinkCard>
          {resume ? (
            <LinkCard href={resume} icon={<FileText className='h-5 w-5' />}>
              Resume
            </LinkCard>
          ) : null}
        </div>
      </section>

      {OTHER_PROJECTS.length ? (
        <section className='mt-12'>
          <Heading>Other projects</Heading>
          <div className='mt-4 grid gap-3'>
            {OTHER_PROJECTS.map((project) => (
              <LinkCard key={project.url} href={project.url} icon={<PenTool className='h-5 w-5' />}>
                <span className='block'>{project.name}</span>
                <span className='mt-0.5 block text-sm font-normal text-zinc-600 dark:text-zinc-400'>{project.description}</span>
              </LinkCard>
            ))}
          </div>
        </section>
      ) : null}
    </MaxWidthWrapper>
  )
}

export default Page
