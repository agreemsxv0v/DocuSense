
import { Inter } from 'next/font/google'
import './globals.css'
import { cn, constructMetadata } from '@/lib/utils'
import Navbar from '@/components/Navbar'
import Providers from '@/components/Providers'

import 'react-loading-skeleton/dist/skeleton.css'
import "simplebar-react/dist/simplebar.min.css"

import { Toaster } from '@/components/ui/toaster'

const inter = Inter({ subsets: ['latin'] })

export const viewport = {
  themeColor: '#0a0a0a',
}

export const metadata = constructMetadata()

// the browser's own bar is coloured to match the page
const themeScript = `try { if (localStorage.getItem('theme') === 'light') { document.documentElement.classList.remove('dark'); document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ffffff') } } catch {}`

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className='dark' suppressHydrationWarning>
      <Providers>
        <body className={cn('min-h-[100dvh] font-sans antialiased grainy', inter.className)}>
          <script dangerouslySetInnerHTML={{ __html: themeScript }} />
          <Toaster />
          <Navbar />
          {children}
        </body>
      </Providers>
    </html>
  )
}
