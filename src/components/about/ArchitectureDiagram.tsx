import { INDEXING, QUERY, type Stage } from '@/config/about'
import { ArrowDown, ArrowRight } from 'lucide-react'
import { Fragment } from 'react'

const Step = ({ stage, n }: { stage: Stage; n: number }) => (
  <li className='flex-1 rounded-lg border bg-white/60 p-3 text-left dark:bg-zinc-900/60'>
    <p className='text-xs font-medium text-blue-600'>{n}</p>
    <p className='mt-0.5 text-sm font-semibold'>{stage.title}</p>
    <p className='mt-1 text-xs text-zinc-600 dark:text-zinc-400'>{stage.tech}</p>
  </li>
)

// the arrow points right on wide screens and down on narrow ones
const Arrow = () => (
  <li aria-hidden className='flex items-center justify-center text-zinc-400 max-lg:py-0.5'>
    <ArrowRight className='hidden h-4 w-4 lg:block' />
    <ArrowDown className='h-4 w-4 lg:hidden' />
  </li>
)

const Lane = ({ label, stages, start }: { label: string; stages: Stage[]; start: number }) => (
  <div>
    <p className='mb-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300'>{label}</p>
    <ol className='flex flex-col gap-1 lg:flex-row lg:gap-2'>
      {stages.map((stage, i) => (
        <Fragment key={stage.title}>
          {i > 0 ? <Arrow /> : null}
          <Step stage={stage} n={start + i} />
        </Fragment>
      ))}
    </ol>
  </div>
)

/** The two paths through the app: a file being added, and a question being asked. */
const ArchitectureDiagram = () => (
  <figure
    aria-label='How a file and a question move through DocuSense'
    className='rounded-xl border p-4 shadow-sm sm:p-6'>
    <Lane label='When a file is added' stages={INDEXING} start={1} />

    <div className='my-4 flex items-center justify-center gap-2 text-xs text-zinc-500'>
      <ArrowDown className='h-4 w-4' />
      pieces and vectors wait in Pinecone
      <ArrowDown className='h-4 w-4' />
    </div>

    <Lane label='When a question is asked' stages={QUERY} start={INDEXING.length + 1} />
    <figcaption className='mt-4 text-xs text-zinc-500'>
      Files under 20,000 characters skip the search and are read whole. The numbers follow the stages described below.
    </figcaption>
  </figure>
)

export default ArchitectureDiagram
