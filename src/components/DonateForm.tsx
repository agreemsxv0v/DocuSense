'use client'

import { Button } from '@/components/ui/button'
import { DEFAULT_DONATION, DONATION_AMOUNTS, type DonationAmount } from '@/config/donations'
import { cn } from '@/lib/utils'
import { Heart, Loader2 } from 'lucide-react'
import { useState } from 'react'

const DonateForm = () => {
  const [amount, setAmount] = useState<DonationAmount>(DEFAULT_DONATION)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const donate = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/donations/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount }),
      })
      const data = (await response.json()) as { url?: string; error?: string }
      if (!response.ok || !data.url) throw new Error(data.error ?? 'Something went wrong.')
      window.location.href = data.url
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
      setLoading(false)
    }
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
            disabled={loading}
            onClick={() => setAmount(value)}
            className={cn(
              'rounded-lg border px-4 py-3 text-lg font-semibold transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2',
              'hover:border-blue-600 disabled:opacity-60',
              amount === value
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                : 'border-zinc-200 dark:border-zinc-700'
            )}>
            ₹{value}
          </button>
        ))}
      </div>

      <Button className='mt-5 w-full' size='lg' disabled={loading} onClick={donate}>
        {loading ? <Loader2 className='mr-2 h-4 w-4 animate-spin' /> : <Heart className='mr-2 h-4 w-4' />}
        Support DocuSense
      </Button>

      <p role='alert' className='mt-3 min-h-5 text-sm text-red-600'>
        {error}
      </p>
    </div>
  )
}

export default DonateForm
