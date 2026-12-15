'use client'

import { Button } from '@/components/ui/button'
import { NOT_CONFIRMED, THANK_YOU, type DonationAmount } from '@/config/donations'
import { watchForOpen } from '@/lib/open-app'
import { IOS_UPI_APPS, upiAppLink, type UpiPayee } from '@/lib/upi'
import { useEffect, useRef, useState } from 'react'

export const NOT_OPENED =
  'If nothing opened, that app may not be installed. Try another app, or pay to the UPI ID below, or scan the QR code with a UPI app on another phone.'

type Props = { payee: UpiPayee; amount: DonationAmount; qr: string; onChange: () => void }

/** On an iPhone: one button for each UPI app, with the QR code and the UPI ID to fall back on. */
const IosPayPanel = ({ payee, amount, qr, onChange }: Props) => {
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
    <div role='status' className='mt-6 text-center'>
      <p className='text-sm text-zinc-600 dark:text-zinc-400'>
        Choose your UPI app to pay <span className='text-2xl font-semibold text-foreground'>₹{amount}</span> to {payee.name}
      </p>

      <div className='mt-4 grid gap-3'>
        {IOS_UPI_APPS.map((app) => (
          <a
            key={app.id}
            href={upiAppLink(payee, amount, app)}
            onClick={tapped}
            className='rounded-lg border px-4 py-3 text-base font-semibold hover:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600'>
            {app.name}
          </a>
        ))}
      </div>

      {stayed ? <p className='mt-3 text-sm text-amber-600 dark:text-amber-400'>{NOT_OPENED}</p> : null}

      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element -- a data address made in the browser
        <img src={qr} alt={`UPI QR code for ₹${amount}`} width={200} height={200} className='mx-auto mt-5 rounded bg-white p-1' />
      ) : null}
      <p className='mt-3 text-xs text-zinc-500'>
        Or pay to <span className='font-mono'>{payee.id}</span>
      </p>
      <Button variant='outline' size='sm' className='mt-2' onClick={copy}>
        {copied ? 'Copied' : 'Copy UPI ID'}
      </Button>

      <p className='mt-4 text-sm'>{THANK_YOU}</p>
      <Button variant='ghost' size='sm' className='mt-3' onClick={onChange}>
        Change amount
      </Button>
      <p className='mt-3 text-xs text-zinc-500'>{NOT_CONFIRMED}</p>
    </div>
  )
}

export default IosPayPanel
