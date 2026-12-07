import LogoMark from './LogoMark'

const Logo = () => (
    <span className='flex items-center gap-2'>
        <LogoMark className='h-8 w-8' />
        <span className='text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100'>
            Docu<span className='text-blue-600'>Sense</span>
        </span>
    </span>
)

export default Logo
