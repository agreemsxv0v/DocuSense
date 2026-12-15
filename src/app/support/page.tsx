import DonateForm from '@/components/DonateForm'
import MaxWidthWrapper from '@/components/MaxWidthWrapper'
import { buttonVariants } from '@/components/ui/button'
import { verifyDonation } from '@/lib/donations'
import { CheckCircle2 } from 'lucide-react'
import Link from 'next/link'

type Props = { searchParams: Promise<{ status?: string; session_id?: string }> }

const Page = async ({ searchParams }: Props) => {
  const { status, session_id } = await searchParams
  // the address bar can say anything: Stripe is asked
  const paid = status === 'success' ? await verifyDonation(session_id) : false

  return (
    <MaxWidthWrapper className='mb-12 mt-24 max-w-xl'>
      <div className='text-center'>
        <h1 className='text-5xl font-bold sm:text-6xl'>DocuSense</h1>
        <p className='mt-3 text-xl font-semibold text-blue-600'>Free to use</p>
        <p className='mt-3 text-zinc-600 dark:text-zinc-400 sm:text-lg'>
          Upload documents, ask questions and get AI-powered answers.
        </p>
      </div>

      {paid ? (
        <div role='status' className='mt-10 flex items-center gap-3 rounded-lg border border-green-300 bg-green-50 p-4 text-green-800 dark:border-green-800 dark:bg-green-950 dark:text-green-200'>
          <CheckCircle2 className='h-5 w-5 shrink-0' />
          Thank you for supporting the development of DocuSense!
        </div>
      ) : status === 'success' ? (
        <p role='status' className='mt-10 rounded-lg border p-4 text-sm text-zinc-600 dark:text-zinc-400'>
          We could not confirm the payment yet. If you were charged, it will be counted shortly.
        </p>
      ) : status === 'cancelled' ? (
        <p role='status' className='mt-10 rounded-lg border p-4 text-sm text-zinc-600 dark:text-zinc-400'>
          No payment was made. DocuSense stays free either way.
        </p>
      ) : null}

      <section className='mt-10 rounded-xl border p-6 shadow-sm'>
        <h2 className='text-2xl font-semibold'>Enjoying DocuSense?</h2>
        <p className='mt-2 text-zinc-600 dark:text-zinc-400'>
          If this project has been useful to you, consider supporting its development.
        </p>
        <DonateForm />
        <p className='mt-2 text-xs text-zinc-500'>
          Donations are voluntary and one-time. They do not unlock any feature: everything in DocuSense works without paying.
        </p>
      </section>

      <div className='mt-8 text-center'>
        <Link href='/chat' className={buttonVariants({ variant: 'ghost' })}>
          Continue using DocuSense
        </Link>
      </div>
    </MaxWidthWrapper>
  )
}

export default Page
