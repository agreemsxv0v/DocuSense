import { getUserSubscriptionPlan } from '@/lib/stripe'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from './ui/dropdown-menu'
import { Button } from './ui/button'
import UserAvatar from './UserAvatar'
import ChangePhotoItem from './ChangePhotoItem'
import RemovePhotoItem, { RemovePhotoProvider } from './RemovePhotoItem'
import Link from 'next/link'
import { Heart } from 'lucide-react'

interface UserAccountNavProps {
    email: string | undefined
    name: string
    imageUrl: string
}

const UserAccountNav = async ({
    email,
    imageUrl,
    name,
}: UserAccountNavProps) => {
    const subscriptionPlan = await getUserSubscriptionPlan()

    return (
        <RemovePhotoProvider>
        <DropdownMenu>
            <DropdownMenuTrigger
                asChild
                className='overflow-visible'>
                <Button className='rounded-full h-8 w-8 aspect-square p-0 bg-transparent hover:bg-transparent'>
                    <span className='sr-only'>{name}</span>
                    <UserAvatar imageUrl={imageUrl} email={email} />
                </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent className='bg-white dark:bg-zinc-900' align='end'>
                <div className='flex items-center justify-start gap-2 p-2'>
                    <div className='flex flex-col space-y-0.5 leading-none'>
                        {name && (
                            <p className='font-medium text-sm text-black dark:text-zinc-100'>
                                {name}
                            </p>
                        )}
                        {email && (
                            <p className='w-[200px] truncate text-xs text-zinc-700 dark:text-zinc-300'>
                                {email}
                            </p>
                        )}
                    </div>
                </div>

                <DropdownMenuSeparator />

                <DropdownMenuItem asChild>
                    <Link href='/dashboard'>Dashboard</Link>
                </DropdownMenuItem>

                <ChangePhotoItem />
                {imageUrl ? <RemovePhotoItem /> : null}

                <DropdownMenuSeparator />

                <DropdownMenuItem asChild>
                    <Link href='/about'>Behind DocuSense</Link>
                </DropdownMenuItem>

                <DropdownMenuItem asChild>
                    {subscriptionPlan?.isSubscribed ? (
                        <Link href='/dashboard/billing'>
                            Manage Subscription
                        </Link>
                    ) : (
                        <Link href='/support'>
                            Support DocuSense{' '}
                            <Heart className='text-red-500 h-4 w-4 ml-1.5' />
                        </Link>
                    )}
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                {/* a plain link, so the whole row is clickable (next/link would prefetch and log out) */}
                <DropdownMenuItem asChild className='cursor-pointer'>
                    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- sign-in addresses need a full page load */}
                    <a href='/api/auth/logout'>Log out</a>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
        </RemovePhotoProvider>
    )
}

export default UserAccountNav