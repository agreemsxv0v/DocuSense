import Link from 'next/link'
import { db } from '@/db'
import MaxWidthWrapper from './MaxWidthWrapper'
import { buttonVariants } from './ui/button'
import {
    LoginLink,
    RegisterLink,
    getKindeServerSession,
} from '@kinde-oss/kinde-auth-nextjs/server'
import { ArrowRight } from 'lucide-react'
import UserAccountNav from './UserAccountNav'
import MobileNav from './MobileNav'
import Logo from './Logo'
import ThemeToggle from './ThemeToggle'

const Navbar = async () => {
    const { getUser } = getKindeServerSession()
    const user = await getUser()
    // a picture the user chose wins over the one from their sign-in account
    const account = user?.id
        ? await db.user.findUnique({ where: { id: user.id } })
        : null

    return (
        <nav className='sticky h-14 inset-x-0 top-0 z-30 w-full border-b border-gray-200 dark:border-zinc-800 bg-white/75 dark:bg-black/75 backdrop-blur-lg transition-all'>
            <MaxWidthWrapper>
                <div className='flex h-14 items-center justify-between border-b border-zinc-200 dark:border-zinc-800'>
                    <Link
                        href='/'
                        className='flex z-40 items-center'>
                        <Logo />
                    </Link>

                    <div className='flex items-center gap-2 sm:gap-4'>
                        <ThemeToggle />

                        {user ? null : <MobileNav />}

                        {/* a visitor's five links only fit on a wide screen; narrower ones have the menu */}
                        <div className={`items-center space-x-4 ${user ? 'flex' : 'hidden lg:flex'}`}>
                            {!user ? (
                                <>
                                    <Link
                                        href='/chat'
                                        className={buttonVariants({
                                            variant: 'ghost',
                                            size: 'sm',
                                        })}>
                                        Try it
                                    </Link>
                                    <Link
                                        href='/about'
                                        className={buttonVariants({
                                            variant: 'ghost',
                                            size: 'sm',
                                        })}>
                                        Behind DocuSense
                                    </Link>
                                    <Link
                                        href='/support'
                                        className={buttonVariants({
                                            variant: 'ghost',
                                            size: 'sm',
                                        })}>
                                        Support
                                    </Link>
                                    <LoginLink
                                        className={buttonVariants({
                                            variant: 'ghost',
                                            size: 'sm',
                                        })}>
                                        Sign in
                                    </LoginLink>
                                    <RegisterLink
                                        className={buttonVariants({
                                            size: 'sm',
                                        })}>
                                        Get started{' '}
                                        <ArrowRight className='ml-1.5 h-5 w-5' />
                                    </RegisterLink>
                                </>
                            ) : (
                                <>
                                    <Link
                                        href='/chat'
                                        className={buttonVariants({
                                            variant: 'ghost',
                                            size: 'sm',
                                        })}>
                                        New chat
                                    </Link>
                                    <Link
                                        href='/dashboard'
                                        className={buttonVariants({
                                            variant: 'ghost',
                                            size: 'sm',
                                            className: 'hidden sm:inline-flex',
                                        })}>
                                        Dashboard
                                    </Link>

                                    <UserAccountNav
                                        name={
                                            !user.given_name || !user.family_name
                                                ? 'Your Account'
                                                : `${user.given_name} ${user.family_name}`
                                        }
                                        email={user.email ?? ''}
                                        imageUrl={account?.imageUrl ?? user.picture ?? ''}
                                    />
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </MaxWidthWrapper>
        </nav>
    )
}

export default Navbar
