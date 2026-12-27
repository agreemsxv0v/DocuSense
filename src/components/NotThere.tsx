import Link from 'next/link'
import { FileQuestion } from 'lucide-react'
import { buttonVariants } from './ui/button'
import { cn } from '@/lib/utils'

type NotThereProps = {
    title: string
    text: string
    links: { href: string; label: string }[]
}

/** What a page that is not there shows: what may have happened, and where to go instead. */
const NotThere = ({ title, text, links }: NotThereProps) => (
    <main className='flex min-h-[calc(100dvh-3.5rem)] flex-col items-center justify-center px-6 py-16 text-center'>
        <FileQuestion className='h-12 w-12 text-zinc-400 dark:text-zinc-500' aria-hidden='true' />
        <h1 className='mt-4 text-2xl font-semibold text-zinc-900 dark:text-zinc-100'>{title}</h1>
        <p className='mt-2 max-w-md text-zinc-600 dark:text-zinc-400'>{text}</p>
        <div className='mt-8 flex w-full max-w-xs flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row'>
            {links.map((link, i) => (
                <Link
                    key={link.href}
                    href={link.href}
                    replace
                    className={cn(buttonVariants({ variant: i === 0 ? 'default' : 'outline' }), 'h-11 sm:h-10')}>
                    {link.label}
                </Link>
            ))}
        </div>
    </main>
)

export default NotThere
