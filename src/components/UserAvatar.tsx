'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

interface UserAvatarProps {
    imageUrl: string
    email: string | undefined
    className?: string
}

/** The user's picture, or the first letter of their email, in a circle. */
const UserAvatar = ({ imageUrl, email, className }: UserAvatarProps) => {
    // a picture that no longer loads shows the letter, not a broken image
    const [isBroken, setIsBroken] = useState(false)
    const imageRef = useRef<HTMLImageElement>(null)
    useEffect(() => {
        // one that failed before the page was ready to hear about it has loaded nothing
        const image = imageRef.current
        setIsBroken(Boolean(image?.complete && image.naturalWidth === 0))
    }, [imageUrl])

    return (
        <span
            className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-600 text-sm font-semibold text-white',
                className,
            )}>
            {imageUrl && !isBroken ? (
                // any host, so not next/image, which needs each one listed
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    ref={imageRef}
                    src={imageUrl}
                    alt='profile picture'
                    referrerPolicy='no-referrer'
                    onError={() => setIsBroken(true)}
                    className='h-full w-full object-cover'
                />
            ) : (
                email?.[0]?.toUpperCase()
            )}
        </span>
    )
}

export default UserAvatar
