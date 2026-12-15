'use client'

import { Button } from '@/components/ui/button'
import { DEFAULT_DONATION, DONATION_AMOUNTS, NOT_CONFIRMED, THANK_YOU, type DonationAmount } from '@/config/donations'
import IosPayPanel from '@/components/IosPayPanel'
import { canOpenUpiApp, payeeFromEnv, platformOf, upiLink } from '@/lib/upi'
import { cn } from '@/lib/utils'
import { Heart } from 'lucide-react'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

const DonateForm = () => {
  const payee = payeeFromEnv()
  const [amount, setAmount] = useState<DonationAmount>(DEFAULT_DONATION)
  // set after the first render, so the page the server sends matches the browser's
  const [onPhone, setOnPhone] = useState(false)
  const [onIphone, setOnIphone] = useState(false)
  const [clicked, setClicked] = useState(false)
  const [qr, setQr] = useState('')

  useEffect(() => {
    setOnPhone(canOpenUpiApp(navigator.userAgent))
    setOnIphone(platformOf(navigator.userAgent, navigator.maxTouchPoints) === 'ios')
  }, [])

  // a new amount is a new code, and the thanks are for the last one
  useEffect(() => {
    setClicked(false)
    setQr('')
  }, [amount])

  useEffect(() => {
    // Android shows no code; computers and iPhones do (an iPhone cannot scan its own screen, but another phone can)
    if (!payee || (onPhone && !onIphone) || !clicked) return
    let current = true
    QRCode.toDataURL(upiLink(payee, amount), { margin: 1, width: 240, errorCorrectionLevel: 'M' })
      .then((url) => current && setQr(url))
      .catch(() => current && setQr(''))
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the payee comes from the environment and never changes
  }, [amount, onPhone, onIphone, clicked])

  const donate = () => {
    if (!payee) return
    setClicked(true)
    // Android opens its app chooser; an iPhone has none, so it gets a button for each app
    if (onPhone && !onIphone) window.location.href = upiLink(payee, amount)
  }

  // once an amount is chosen and confirmed, only that amount and the way to pay are shown
  if (payee && clicked && onIphone) {
    return <IosPayPanel payee={payee} amount={amount} qr={qr} onChange={() => setClicked(false)} />
  }

  if (payee && clicked) {
    return (
      <div role='status' className='mt-6 text-center'>
        <p className='text-sm text-zinc-600 dark:text-zinc-400'>
          {onPhone ? 'Paying' : 'Scan with a UPI app on your phone to pay'}{' '}
          <span className='text-2xl font-semibold text-foreground'>₹{amount}</span>
          {onPhone ? '' : ` to ${payee.name}`}
        </p>

        {!onPhone ? (
          <>
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element -- a data address made in the browser
              <img src={qr} alt={`UPI QR code for ₹${amount}`} width={240} height={240} className='mx-auto my-4 rounded bg-white p-1' />
            ) : (
              <div className='mx-auto my-4 h-60 w-60 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800' />
            )}
            <p className='text-xs text-zinc-500'>
              Or pay to <span className='font-mono'>{payee.id}</span>
            </p>
          </>
        ) : (
          <Button className='mt-4 w-full' size='lg' onClick={() => (window.location.href = upiLink(payee, amount))}>
            Open UPI app again
          </Button>
        )}

        <p className='mt-4 text-sm'>{THANK_YOU}</p>
        <Button variant='ghost' size='sm' className='mt-3' onClick={() => setClicked(false)}>
          Change amount
        </Button>
        <p className='mt-3 text-xs text-zinc-500'>{NOT_CONFIRMED}</p>
      </div>
    )
  }

  return (
    <div className='mt-6'>
      <div role='radiogroup' aria-label='Donation amount' className='grid grid-cols-3 gap-3'>
        {DONATION_AMOUNTS.map((value) => (
          <button
            key={value}
            type='button'
            role='radio'
            aria-checked={amount === value}
            onClick={() => setAmount(value)}
            className={cn(
              'rounded-lg border px-4 py-3 text-lg font-semibold transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2',
              'hover:border-blue-600',
              amount === value
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                : 'border-zinc-200 dark:border-zinc-700'
            )}>
            ₹{value}
          </button>
        ))}
      </div>

      <Button className='mt-5 w-full' size='lg' disabled={!payee} onClick={donate}>
        <Heart className='mr-2 h-4 w-4' />
        Support DocuSense
      </Button>

      {!payee ? (
        <p role='status' className='mt-3 text-sm text-zinc-500'>
          Donations are not set up yet.
        </p>
      ) : null}

      <p className='mt-3 text-xs text-zinc-500'>{NOT_CONFIRMED}</p>
    </div>
  )
}

export default DonateForm
