import ArchitectureDiagram from '@/components/about/ArchitectureDiagram'
import MaxWidthWrapper from '@/components/MaxWidthWrapper'
import { buttonVariants } from '@/components/ui/button'
import {
  CHALLENGES,
  CREATOR,
  GITHUB_PROFILE,
  GITHUB_REPO,
  LIVE_APP,
  profileLinks,
  STACK,
  VALIDATION,
  WHY,
} from '@/config/about'
import { constructMetadata, cn } from '@/lib/utils'
import { ArrowRight, ExternalLink, FileText, Github, Linkedin } from 'lucide-react'
import type { ReactNode } from 'react'

export const metadata = constructMetadata({
  title: 'Behind DocuSense',
  description: 'How DocuSense was engineered, what was measured, and who built it.',
})

// a quiet fade-in, skipped for people who ask their device for less motion
const appear = 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-500'

const Section = ({ id, title, lead, children }: { id: string; title: string; lead?: string; children: ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-title`} className={cn('mt-16 scroll-mt-20', appear)}>
    <h2 id={`${id}-title`} className='text-2xl font-bold sm:text-3xl'>
      {title}
    </h2>
    {lead ? <p className='mt-2 max-w-2xl text-zinc-600 dark:text-zinc-400'>{lead}</p> : null}
    <div className='mt-6'>{children}</div>
  </section>
)

const LinkButton = ({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) => (
  <a
    href={href}
    target='_blank'
    rel='noopener noreferrer'
    className={buttonVariants({ variant: primary ? 'default' : 'outline', size: 'sm' })}>
    {children}
  </a>
)

const Page = () => {
  const { linkedin, resume } = profileLinks()

  return (
    <MaxWidthWrapper className='mb-20 mt-16 max-w-4xl sm:mt-24'>
      {/* 1. the creator */}
      <header className={appear}>
        <p className='text-sm font-semibold text-blue-600'>Behind DocuSense</p>
        <h1 className='mt-2 text-4xl font-bold sm:text-5xl'>Built with curiosity. Engineered with purpose.</h1>

        <div className='mt-8 rounded-xl border p-5 shadow-sm sm:p-6'>
          <p className='text-xl font-semibold'>{CREATOR.name}</p>
          <p className='text-sm text-zinc-500'>{CREATOR.title}</p>
          <p className='mt-3 max-w-2xl text-zinc-700 dark:text-zinc-300'>{CREATOR.intro}</p>
          <ul className='mt-3 flex flex-wrap gap-2'>
            {CREATOR.interests.map((interest) => (
              <li key={interest} className='rounded-full border px-3 py-1 text-xs text-zinc-600 dark:text-zinc-400'>
                {interest}
              </li>
            ))}
          </ul>
          <div className='mt-5 flex flex-wrap gap-2'>
            <LinkButton href={GITHUB_PROFILE}>
              <Github className='mr-1.5 h-4 w-4' /> GitHub
            </LinkButton>
            {linkedin ? (
              <LinkButton href={linkedin}>
                <Linkedin className='mr-1.5 h-4 w-4' /> LinkedIn
              </LinkButton>
            ) : null}
            {resume ? (
              <LinkButton href={resume}>
                <FileText className='mr-1.5 h-4 w-4' /> Resume
              </LinkButton>
            ) : null}
          </div>
        </div>
      </header>

      {/* 2. why */}
      <Section id='why' title='Why I built DocuSense'>
        <div className='grid gap-4 md:grid-cols-2'>
          <div className='rounded-xl border p-5'>
            <h3 className='font-semibold'>The problem</h3>
            <ul className='mt-2 list-disc space-y-2 pl-5 text-sm text-zinc-700 dark:text-zinc-300'>
              {WHY.problem.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div className='rounded-xl border p-5'>
            <h3 className='font-semibold'>The approach</h3>
            <p className='mt-2 text-sm text-zinc-700 dark:text-zinc-300'>{WHY.solution}</p>
          </div>
        </div>
      </Section>

      {/* 3. architecture */}
      <Section
        id='engineering'
        title='Engineering behind DocuSense'
        lead='This is the path as the code takes it today: one path when a file is added, one when a question is asked.'>
        <ArchitectureDiagram />
      </Section>

      {/* 4. stack */}
      <Section id='stack' title='Technology stack' lead='Only what the repository actually uses.'>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
          {STACK.map((group) => (
            <div key={group.label} className='rounded-xl border p-4'>
              <h3 className='text-sm font-semibold text-blue-600'>{group.label}</h3>
              <ul className='mt-2 space-y-1 text-sm text-zinc-700 dark:text-zinc-300'>
                {group.items.map((item) => (
                  <li key={item.name}>{item.name}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      {/* 5. challenges */}
      <Section
        id='challenges'
        title='Engineering challenges'
        lead='Real problems met while building it, what was done, and what was measured afterwards.'>
        <div className='grid gap-4 md:grid-cols-2'>
          {CHALLENGES.map((challenge) => (
            <article key={challenge.title} className='rounded-xl border p-5'>
              <h3 className='text-lg font-semibold'>{challenge.title}</h3>
              <dl className='mt-3 space-y-3 text-sm'>
                {(
                  [
                    ['Problem', challenge.problem],
                    ['Why it was hard', challenge.hard],
                    ['What I did', challenge.approach],
                    ['What was measured', challenge.result],
                  ] as const
                ).map(([label, text]) => (
                  <div key={label}>
                    <dt className='text-xs font-semibold uppercase tracking-wide text-zinc-500'>{label}</dt>
                    <dd className='mt-0.5 text-zinc-700 dark:text-zinc-300'>{text}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      </Section>

      {/* 6. validation */}
      <Section id='validation' title='Project validation' lead='What was tested, with its scope and its limits.'>
        <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
          {VALIDATION.results.map((result) => (
            <div key={result.label} className='rounded-xl border p-4'>
              <p className='text-2xl font-bold text-blue-600'>{result.value}</p>
              <p className='mt-1 text-sm font-medium'>{result.label}</p>
              <p className='mt-1 text-xs text-zinc-500'>{result.note}</p>
            </div>
          ))}
        </div>

        <div className='mt-4 grid gap-4 md:grid-cols-2'>
          <div className='rounded-xl border p-5'>
            <h3 className='font-semibold'>A live test on the deployed site</h3>
            <ul className='mt-2 list-disc space-y-1.5 pl-5 text-sm text-zinc-700 dark:text-zinc-300'>
              {VALIDATION.live.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div className='rounded-xl border border-amber-300/60 p-5 dark:border-amber-500/40'>
            <h3 className='font-semibold'>Scope and limits</h3>
            <ul className='mt-2 list-disc space-y-1.5 pl-5 text-sm text-zinc-700 dark:text-zinc-300'>
              {VALIDATION.limits.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {/* 7. links */}
      <Section id='explore' title='Explore my work'>
        <div className='flex flex-wrap gap-3'>
          <LinkButton href={LIVE_APP} primary>
            Try DocuSense <ArrowRight className='ml-1.5 h-4 w-4' />
          </LinkButton>
          <LinkButton href={GITHUB_REPO}>
            <Github className='mr-1.5 h-4 w-4' /> DocuSense repository <ExternalLink className='ml-1.5 h-3.5 w-3.5' />
          </LinkButton>
          <LinkButton href={GITHUB_PROFILE}>
            <Github className='mr-1.5 h-4 w-4' /> GitHub profile
          </LinkButton>
          {linkedin ? (
            <LinkButton href={linkedin}>
              <Linkedin className='mr-1.5 h-4 w-4' /> LinkedIn
            </LinkButton>
          ) : null}
          {resume ? (
            <LinkButton href={resume}>
              <FileText className='mr-1.5 h-4 w-4' /> Resume
            </LinkButton>
          ) : null}
        </div>
      </Section>
    </MaxWidthWrapper>
  )
}

export default Page
