'use client'

import { Button, buttonVariants } from '@/components/ui/button'
import { NOT_CONFIRMED, THANK_YOU, type DonationAmount } from '@/config/donations'
import { watchForOpen } from '@/lib/open-app'
import { IOS_UPI_APPS, upiAppLink, upiLink, type Platform, type UpiPayee } from '@/lib/upi'
import { cn } from '@/lib/utils'
import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export const NOT_OPENED =
  'If nothing opened, that app may not be installed. Try another app, or pay to the UPI ID below, or scan the QR code with a UPI app on another phone.'

export const NOT_OPENED_ANDROID =
  'If nothing opened, you may not have a UPI app installed. Pay to the UPI ID below, or scan the QR code with a UPI app on another phone.'

type Props = { payee: UpiPayee; amount: DonationAmount; qr: string; platform: Platform; onChange: () => void }

// a plain <details> is a dropdown that needs no script, and works the same on every device
const chevron = 'h-4 w-4 transition-transform group-open:rotate-180'

/**
 * What is shown once an amount is chosen. The same layout everywhere: the amount, a way to pay,
 * and the QR code and UPI ID as a fallback.
 * - iPhone: a dropdown of UPI apps (an iPhone has no app chooser of its own).
 * - Android: one button that opens Android's own app chooser.
 * - Computer: the QR code is the way to pay, so it is open.
 */
const PayPanel = ({ payee, amount, qr, platform, onChange }: Props) => {
  const [stayed, setStayed] = useState(false)
  const [copied, setCopied] = useState(false)
  const stop = useRef<() => void>()

  useEffect(() => () => stop.current?.(), [])

  const tapped = () => {
    setStayed(false)
    stop.current?.()
    stop.current = watchForOpen(() => setStayed(true))
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payee.id)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div role='status' className='mt-6'>
      <div className='text-center'>
        <p className='text-sm text-zinc-500'>{platform === 'desktop' ? 'Scan with a UPI app on your phone to donate to' : 'Donating to'} {payee.name}</p>
        <p className='text-4xl font-semibold'>₹{amount}</p>
      </div>

      {platform === 'ios' ? (
        <details className='group mt-5 rounded-lg border'>
          <summary className='flex cursor-pointer list-none items-center justify-between px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden'>
            Pay with a UPI app
            <ChevronDown className={chevron} />
          </summary>
          <div className='grid border-t'>
            {IOS_UPI_APPS.map((app) => (
              <a
                key={app.id}
                href={upiAppLink(payee, amount, app)}
                onClick={tapped}
                className='px-4 py-3 hover:bg-zinc-100 dark:hover:bg-zinc-800 [&:not(:last-child)]:border-b'>
                {app.name}
              </a>
            ))}
          </div>
        </details>
      ) : null}

      {platform === 'android' ? (
        <a href={upiLink(payee, amount)} onClick={tapped} className={cn(buttonVariants({ size: 'lg' }), 'mt-5 w-full')}>
          Pay with a UPI app
        </a>
      ) : null}

      {stayed ? (
        <p className='mt-3 text-sm text-amber-600 dark:text-amber-400'>{platform === 'ios' ? NOT_OPENED : NOT_OPENED_ANDROID}</p>
      ) : null}

      <details open={platform === 'desktop'} className='group mt-3 rounded-lg border'>
        <summary className='flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm text-zinc-600 dark:text-zinc-400 [&::-webkit-details-marker]:hidden'>
          QR code or UPI ID
          <ChevronDown className={chevron} />
        </summary>
        <div className='border-t px-4 py-4 text-center'>
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data address made in the browser
            <img src={qr} alt={`UPI QR code for ₹${amount}`} width={200} height={200} className='mx-auto rounded bg-white p-1' />
          ) : platform === 'desktop' ? (
            <div className='mx-auto h-[200px] w-[200px] animate-pulse rounded bg-zinc-100 dark:bg-zinc-800' />
          ) : null}
          <p className='mt-3 text-xs text-zinc-500'>
            UPI ID <span className='font-mono'>{payee.id}</span>
          </p>
          <Button variant='outline' size='sm' className='mt-2' onClick={copy}>
            {copied ? 'Copied' : 'Copy UPI ID'}
          </Button>
        </div>
      </details>

      <p className='mt-5 text-center text-sm'>{THANK_YOU}</p>
      <div className='mt-2 text-center'>
        <Button variant='ghost' size='sm' onClick={onChange}>
          Change amount
        </Button>
      </div>
      <p className='mt-2 text-center text-xs text-zinc-500'>{NOT_CONFIRMED}</p>
    </div>
  )
}

export default PayPanel
