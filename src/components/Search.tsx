'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useDebounce } from 'use-debounce'

import { SearchIcon } from 'lucide-react'
import React from 'react'

const Search = ({ search }: { search?: string }) => {
    const router = useRouter()
    const searchParams = useSearchParams()
    const initialRender = useRef(true)

    const [text, setText] = useState(search)
    const [query] = useDebounce(text, 750)

    useEffect(() => {
        if (initialRender.current) {
            initialRender.current = false
            return
        }

        // other choices in the address, such as the kind of file shown, stay
        const params = new URLSearchParams(searchParams.toString())
        if (query) params.set('search', query)
        else params.delete('search')
        const rest = params.toString()
        router.push(`/dashboard${rest ? `?${rest}` : ''}`)
    }, [query])

    return (
        <div className='relative w-full sm:mx-4 sm:max-w-2xl sm:flex-1 rounded-full shadow-sm bg-white dark:bg-zinc-900 border-black dark:border-zinc-700'>
            <div className='absolute inset-y-0 left-0 flex items-center pl-3'>
                <SearchIcon
                    className='h-5 w-5 text-gray-400'
                    aria-hidden='true'
                />
            </div>
            <input
                value={text}
                placeholder='Search your file...'
                onChange={e => setText(e.target.value)}
                className='block w-full rounded-full border-[2px] py-2 pl-12 pr-4 text-gray-900 dark:text-zinc-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-sky-600 sm:text-sm border-black dark:border-zinc-700 focus:border-transparent'
            />
        </div>
    )
}

export default Search
