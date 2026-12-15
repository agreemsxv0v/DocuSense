import { recordDonationEvent } from '@/lib/donations'
import { stripe } from '@/lib/stripe'
import { headers } from 'next/headers'
import type Stripe from 'stripe'

// Own endpoint and own secret: the subscription webhook (../stripe) is not involved.
export async function POST(request: Request) {
  const secret = process.env.STRIPE_DONATION_WEBHOOK_SECRET
  if (!secret) return new Response('Donations are not set up.', { status: 503 })

  const body = await request.text()
  const signature = (await headers()).get('Stripe-Signature') ?? ''

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret)
  } catch {
    return new Response('Invalid signature', { status: 400 })
  }

  try {
    const result = await recordDonationEvent(event)
    return Response.json({ received: true, result })
  } catch (error) {
    // Stripe sends the event again later
    console.error('Could not record a donation event:', error instanceof Error ? error.message : error)
    return new Response('Could not record the event', { status: 500 })
  }
}
