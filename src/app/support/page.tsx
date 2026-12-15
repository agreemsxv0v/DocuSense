import DonateForm from '@/components/DonateForm'
import MaxWidthWrapper from '@/components/MaxWidthWrapper'
import { buttonVariants } from '@/components/ui/button'
import Link from 'next/link'

const Page = () => (
  <MaxWidthWrapper className='mb-12 mt-24 max-w-xl'>
    <div className='text-center'>
      <h1 className='text-5xl font-bold sm:text-6xl'>DocuSense</h1>
      <p className='mt-3 text-xl font-semibold text-blue-600'>Free to use.</p>
      <p className='mt-3 text-zinc-600 dark:text-zinc-400 sm:text-lg'>
        Upload documents, ask questions and get AI-powered answers.
      </p>
    </div>

    <section className='mt-10 rounded-xl border p-6 shadow-sm'>
      <h2 className='text-2xl font-semibold'>Enjoying DocuSense?</h2>
      <p className='mt-2 text-zinc-600 dark:text-zinc-400'>
        If this project has been useful to you, consider supporting its development.
      </p>
      <DonateForm />
      <p className='mt-2 text-xs text-zinc-500'>
        Donations are voluntary. They do not unlock any feature: everything in DocuSense works without paying.
      </p>
    </section>

    <div className='mt-8 text-center'>
      <Link href='/chat' className={buttonVariants({ variant: 'ghost' })}>
        Continue using DocuSense
      </Link>
    </div>
  </MaxWidthWrapper>
)

export default Page
