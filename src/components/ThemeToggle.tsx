'use client'

import { Moon, Sun } from 'lucide-react'
import { Button } from './ui/button'

const ThemeToggle = () => {
    const toggle = () => {
        const isDark = document.documentElement.classList.toggle('dark')
        localStorage.setItem('theme', isDark ? 'dark' : 'light')
        // the browser's own bar follows
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#0a0a0a' : '#ffffff')
    }

    return (
        <Button
            variant='ghost'
            onClick={toggle}
            aria-label='Switch between dark and light theme'
            title='Switch theme'
            className='z-40 h-9 w-9 p-0'>
            {/* CSS picks the icon, so it is right on first paint */}
            <Sun className='hidden h-4 w-4 dark:block' />
            <Moon className='h-4 w-4 dark:hidden' />
        </Button>
    )
}

export default ThemeToggle
