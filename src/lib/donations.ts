// One-time donations through Stripe Checkout. Kept apart from the subscription code
// (src/lib/stripe.ts, src/trpc): it shares only the Stripe client.

import { DONATION_AMOUNTS, DONATION_CURRENCY, type DonationAmount } from '@/config/donations'
import { db } from '@/db'
import { stripe } from '@/lib/stripe'
import { absoluteUrl } from '@/lib/utils'
import type Stripe from 'stripe'

export const DONATION_KIND = 'donation'

export const isDonationAmount = (value: unknown): value is DonationAmount =>
  typeof value === 'number' && (DONATION_AMOUNTS as readonly number[]).includes(value)

/** Stripe counts in the smallest unit: paise. */
export const toPaise = (rupees: DonationAmount) => rupees * 100

export const isConfigured = () => Boolean(process.env.STRIPE_SECRET_KEY)

/** Opens a one-time payment page at Stripe and notes it as pending. */
export const createDonationSession = async (amount: DonationAmount, userId?: string | null) => {
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: DONATION_CURRENCY,
          unit_amount: toPaise(amount),
          product_data: { name: 'Support DocuSense' },
        },
      },
    ],
    // the {CHECKOUT_SESSION_ID} is filled in by Stripe
    success_url: absoluteUrl('/support?status=success&session_id={CHECKOUT_SESSION_ID}'),
    cancel_url: absoluteUrl('/support?status=cancelled'),
    metadata: { kind: DONATION_KIND, amount: String(amount), ...(userId ? { userId } : {}) },
  })

  await db.donation.create({
    data: {
      stripeSessionId: session.id,
      amount: toPaise(amount),
      currency: DONATION_CURRENCY,
      ...(userId ? { userId } : {}),
    },
  })

  return session.url
}

const isDonation = (session: Stripe.Checkout.Session) =>
  session.mode === 'payment' && session.metadata?.kind === DONATION_KIND

/** Asks Stripe, not the address bar, whether this session was paid. */
export const verifyDonation = async (sessionId: string | undefined) => {
  if (!sessionId || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) return false
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId)
    return isDonation(session) && session.payment_status === 'paid'
  } catch {
    return false
  }
}

/**
 * Records what a webhook event says. Safe to receive twice: a paid donation stays
 * paid, and a late "failed" or "expired" never undoes it.
 */
export const recordDonationEvent = async (event: Stripe.Event) => {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object
      // a card payment is paid at once; others are confirmed by a later event
      if (!isDonation(session) || session.payment_status !== 'paid') return 'ignored'

      const known = await db.donation.findUnique({ where: { stripeSessionId: session.id } })
      if (known?.status === 'PAID') return 'duplicate'

      await db.donation.upsert({
        where: { stripeSessionId: session.id },
        update: { status: 'PAID' },
        create: {
          stripeSessionId: session.id,
          amount: session.amount_total ?? 0,
          currency: session.currency ?? DONATION_CURRENCY,
          status: 'PAID',
          ...(session.metadata?.userId ? { userId: session.metadata.userId } : {}),
        },
      })
      return 'paid'
    }

    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired': {
      const session = event.data.object
      if (!isDonation(session)) return 'ignored'

      await db.donation.updateMany({
        where: { stripeSessionId: session.id, status: 'PENDING' },
        data: { status: event.type === 'checkout.session.expired' ? 'EXPIRED' : 'FAILED' },
      })
      return 'closed'
    }

    default:
      return 'ignored'
  }
}
