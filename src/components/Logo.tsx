const Logo = () => (
    <span className='flex items-center gap-2'>
        {/* speech bubble with lines of text inside */}
        <svg
            viewBox='0 0 32 32'
            className='h-8 w-8 text-blue-600'
            aria-hidden='true'>
            <path
                fill='currentColor'
                d='M8 2h16a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H14l-7 5v-5.1A6 6 0 0 1 2 20V8a6 6 0 0 1 6-6Z'
            />
            <path
                fill='none'
                stroke='white'
                strokeWidth='2.5'
                strokeLinecap='round'
                d='M9 9h14M9 14h14M9 19h8'
            />
        </svg>
        <span className='text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100'>
            Docu<span className='text-blue-600'>Sense</span>
        </span>
    </span>
)

export default Logo
