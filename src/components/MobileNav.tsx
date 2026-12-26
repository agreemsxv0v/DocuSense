'use client'

import { ArrowRight, Menu } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

/** Menu for visitors on phones and tablets. Signed-in users have the account menu instead. */
const MobileNav = () => {
    const [isOpen, setOpen] = useState<boolean>(false)

    const toggleOpen = () => setOpen(prev => !prev)

    const pathname = usePathname()

    useEffect(() => {
        if (isOpen) setOpen(false)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname])

    const closeOnCurrent = (href: string) => {
        if (pathname === href) {
            toggleOpen()
        }
    }

    return (
        <div className='lg:hidden'>
            <button
                type='button'
                onClick={toggleOpen}
                aria-label='menu'
                aria-expanded={isOpen}
                className='relative z-50 -m-2 flex p-2'>
                <Menu className='h-5 w-5 text-zinc-700 dark:text-zinc-300' />
            </button>

            {isOpen ? (
                <div className='fixed animate-in slide-in-from-top-5 fade-in-20 inset-0 z-0 w-full'>
                    <ul className='absolute bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 shadow-xl grid w-full px-10 pt-16 pb-6'>
                        <li>
                            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- sign-in addresses need a full page load */}
                            <a
                                className='flex items-center w-full py-3.5 font-semibold text-blue-600 dark:text-blue-400'
                                href='/api/auth/register'>
                                Get started
                                <ArrowRight className='ml-2 h-5 w-5' />
                            </a>
                        </li>
                        <li className='h-px w-full bg-gray-300 dark:bg-zinc-700' />
                        <li>
                            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- sign-in addresses need a full page load */}
                            <a
                                className='flex items-center w-full py-3.5 font-semibold'
                                href='/api/auth/login'>
                                Sign in
                            </a>
                        </li>
                        <li className='h-px w-full bg-gray-300 dark:bg-zinc-700' />
                        <li>
                            <Link
                                onClick={() => closeOnCurrent('/chat')}
                                className='flex items-center w-full py-3.5 font-semibold'
                                href='/chat'>
                                Try it
                            </Link>
                        </li>
                        <li className='h-px w-full bg-gray-300 dark:bg-zinc-700' />
                        <li>
                            <Link
                                onClick={() => closeOnCurrent('/about')}
                                className='flex items-center w-full py-3.5 font-semibold'
                                href='/about'>
                                Behind DocuSense
                            </Link>
                        </li>
                        <li className='h-px w-full bg-gray-300 dark:bg-zinc-700' />
                        <li>
                            <Link
                                onClick={() =>
                                    closeOnCurrent('/support')
                                }
                                className='flex items-center w-full py-3.5 font-semibold'
                                href='/support'>
                                Support
                            </Link>
                        </li>
                    </ul>
                </div>
            ) : null}
        </div>
    )
}

export default MobileNav