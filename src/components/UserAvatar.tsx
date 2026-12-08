import { cn } from '@/lib/utils'

interface UserAvatarProps {
    imageUrl: string
    email: string | undefined
    className?: string
}

/** The user's picture, or the first letter of their email, in a circle. */
const UserAvatar = ({ imageUrl, email, className }: UserAvatarProps) => (
    <span
        className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-600 text-sm font-semibold text-white',
            className,
        )}>
        {imageUrl ? (
            // any host, so not next/image, which needs each one listed
            // eslint-disable-next-line @next/next/no-img-element
            <img
                src={imageUrl}
                alt='profile picture'
                referrerPolicy='no-referrer'
                className='h-full w-full object-cover'
            />
        ) : (
            email?.[0]?.toUpperCase()
        )}
    </span>
)

export default UserAvatar
