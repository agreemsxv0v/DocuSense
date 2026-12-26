import MaxWidthWrapper from "@/components/MaxWidthWrapper";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import Image from "next/image";
import { RegisterLink, getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server';

const Home = async () => {
  const { getUser } = getKindeServerSession()
  const user = await getUser()

  return (
    <>
      <MaxWidthWrapper className="mb-12 mt-28 sm:mt-40 [@media(max-height:500px)]:mt-10 flex flex-col items-center justify-center text-center">
        <div className="mx-auto mb-4 flex max-w-fit items-center justify-center space-x-2 overflow-hidden rounded-full border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-7 py-2 shadow-md backdrop-blur transition-all hover:border-gray-300 dark:hover:border-zinc-700 hover:bg-white/50 dark:hover:bg-zinc-800/50">
          <p className="text-sm font-semibold text-gray-700 dark:text-zinc-300">DocuSense is now public!</p>
        </div>
        <h1 className="max-w-4xl text-5xl font-bold md:text-6xl lg:text-7xl">
          Chat with your <span className="text-blue-600">documents</span> in seconds.
        </h1>
        <p className="mt-5 max-w-prose text-zinc-700 dark:text-zinc-300 sm:text-lg">
          DocuSense lets you have conversations with your PDF, Word, Excel, CSV and text files. Simply upload your file and start asking questions right away.
        </p>

        {/* side by side, or one above the other on a narrow phone */}
        <div className="mt-5 flex flex-col items-center gap-3 sm:flex-row">
          {!user ? (
            <>
              <RegisterLink
                className={buttonVariants({
                  size: "lg",
                })}>
                Get started{' '}
                <ArrowRight className='ml-2 h-5 w-5' />
              </RegisterLink>
              <Link
                href='/chat'
                className={buttonVariants({
                  size: "lg",
                  variant: "outline",
                })}>
                Try it
              </Link>
            </>
          ) : (
            <>
              <Link
                href='/chat'
                className={buttonVariants({
                  size: "lg",
                })}>
                <Plus className='mr-2 h-5 w-5' />
                New chat
              </Link>
              <Link
                href='/dashboard'
                className={buttonVariants({
                  size: "lg",
                  variant: "outline",
                })}>
                Jump to Dashboard {' '}
                <ArrowRight className='ml-2 h-5 w-5' />
              </Link>
            </>
          )}
        </div>


      </MaxWidthWrapper>

      {/* Value proposition section */}
      <div>
        <div className="relative isolate">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-40 -z-10 transform-gpu overflow-hidden blur-3xl sm:-top-80">
            <div style={{
              clipPath: "polygon(74.1% 44.1%, 100% 61.6%, 97.5% 26.9%, 85.5% 0.1%, 80.7% 2%, 72.5% 32.5%, 60.2% 62.4%, 52.4% 68.1%, 47.5% 58.3%, 45.2% 34.5%, 27.5% 76.7%, 0.1% 64.9%, 17.9% 100%, 27.6% 76.8%, 76.1% 97.7%, 74.1% 44.1%)"
            }} className="relative left-[calc(50% - 11rem)] aspect-[1155/678] w-[36.125rem] -translate-x-1/2 rotate-[30deg] bg-gradient-to-tr from-[#ff80b5] to-[#9089fc] opacity-30 sm:left-[calc(50% - 30rem)] sm:w-[72.1875]" />
          </div>
          <div>
            <div className="mx-auto max-w-6xl px-6 lg:px-8">
              <div className="mt-16 flow-root sm:mt-24">
                <div className="-m-2 rounded-xl bg-gray-900/5 dark:bg-white/5 p-2 ring-1 ring-inset ring-gray-900/10 dark:ring-white/10 lg:-m-4 lg:rounded-2xl lg:p-4">
                  <Image
                    src="/chat-preview.jpg"
                    alt="product preview"
                    width={1887}
                    height={916}
                    quality={85}
                    sizes="(min-width: 1152px) 1152px, 100vw"
                    priority
                    className="dark-invert rounded-md bg-white p-2 sm:p-8 md:p-20 shadow-2xl ring-1 ring-gray-900/10 dark:shadow-none"
                  />
                </div>
              </div>
            </div>
          </div>


          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-40 -z-10 transform-gpu overflow-hidden blur-3xl sm:-top-80">
            <div style={{
              clipPath: "polygon(74.1% 44.1%, 100% 61.6%, 97.5% 26.9%, 85.5% 0.1%, 80.7% 2%, 72.5% 32.5%, 60.2% 62.4%, 52.4% 68.1%, 47.5% 58.3%, 45.2% 34.5%, 27.5% 76.7%, 0.1% 64.9%, 17.9% 100%, 27.6% 76.8%, 76.1% 97.7%, 74.1% 44.1%)"
            }} className="relative left-[calc(50% - 13rem)] aspect-[1155/678] w-[36.125rem] -translate-x-1/2 rotate-[30deg] bg-gradient-to-tr from-[#ff80b5] to-[#9089fc] opacity-30 sm:left-[calc(50% - 36rem)] sm:w-[72.1875]" />
          </div>

        </div>
      </div>

      {/* Feature section */}

      <div className='mx-auto mt-32 max-w-5xl sm:mt-56'>
        <div className='mb-12 px-6 lg:px-8'>
          <div className='mx-auto max-w-2xl sm:text-center'>
            <h2 className='mt-2 font-bold text-4xl text-gray-900 dark:text-zinc-100 sm:text-5xl'>
              How it works
            </h2>
            <p className='mt-4 text-lg text-gray-600 dark:text-zinc-400'>
              Chatting to your files has never been
              easier than with DocuSense.
            </p>
          </div>
        </div>

        {/* Steps  */}

        <ol className='my-8 space-y-4 px-4 pt-8 sm:px-6 lg:px-8 md:flex md:space-x-12 md:space-y-0'>
          <li className='md:flex-1'>
            <div className='flex flex-col space-y-2 border-l-4 border-zinc-300 dark:border-zinc-700 py-2 pl-4 md:border-l-0 md:border-t-2 md:pb-0 md:pl-0 md:pt-4'>
              <span className='text-sm font-medium text-blue-600'>
                Step 1
              </span>
              <span className='text-xl font-semibold'>
                Sign up for an account
              </span>
              <span className='mt-2 text-zinc-700 dark:text-zinc-300'>
                It is free to use, and you can{' '}
                <Link
                  href='/support'
                  className='text-blue-700 underline underline-offset-2'>
                  support it
                </Link>{' '}
                if you like.
              </span>
            </div>
          </li>
          <li className='md:flex-1'>
            <div className='flex flex-col space-y-2 border-l-4 border-zinc-300 dark:border-zinc-700 py-2 pl-4 md:border-l-0 md:border-t-2 md:pb-0 md:pl-0 md:pt-4'>
              <span className='text-sm font-medium text-blue-600'>
                Step 2
              </span>
              <span className='text-xl font-semibold'>
                Upload your file
              </span>
              <span className='mt-2 text-zinc-700 dark:text-zinc-300'>
                We&apos;ll process your file and make it
                ready for you to chat with.
              </span>
            </div>
          </li>
          <li className='md:flex-1'>
            <div className='flex flex-col space-y-2 border-l-4 border-zinc-300 dark:border-zinc-700 py-2 pl-4 md:border-l-0 md:border-t-2 md:pb-0 md:pl-0 md:pt-4'>
              <span className='text-sm font-medium text-blue-600'>
                Step 3
              </span>
              <span className='text-xl font-semibold'>
                Start asking questions
              </span>
              <span className='mt-2 text-zinc-700 dark:text-zinc-300'>
                It&apos;s that simple. Try DocuSense today.
              </span>
            </div>
          </li>
        </ol>

        <div className='mx-auto max-w-6xl px-6 lg:px-8'>
          <div className='mt-16 flow-root sm:mt-24'>
            <div className='-m-2 rounded-xl bg-gray-900/5 dark:bg-white/5 p-2 ring-1 ring-inset ring-gray-900/10 dark:ring-white/10 lg:-m-4 lg:rounded-2xl lg:p-4'>
              <Image
                src='/upload-preview.jpg'
                alt='uploading preview'
                width={1288}
                height={707}
                quality={85}
                sizes="(min-width: 1152px) 1152px, 100vw"
                className='dark-invert rounded-md bg-white p-2 sm:p-8 md:p-20 shadow-2xl ring-1 ring-gray-900/10 dark:shadow-none'
              />
            </div>
          </div>
        </div>

        {/* the end of the page: no room left under it */}
        <footer className='mx-auto mt-10 flex max-w-6xl flex-wrap items-center justify-center gap-x-6 px-6 pb-4 text-sm text-zinc-500 sm:mt-16 sm:pb-8 lg:px-8'>
          <Link href='/about' className='py-3 hover:text-foreground'>
            Behind DocuSense
          </Link>
          <Link href='/support' className='py-3 hover:text-foreground'>
            Support
          </Link>
          <a href='https://github.com/agreemsxv0v/DocuSense' target='_blank' rel='noopener noreferrer' className='py-3 hover:text-foreground'>
            GitHub
          </a>
        </footer>
      </div>
    </>
  )
}

export default Home
