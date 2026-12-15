import { db } from '@/db'
import { stripe } from '@/lib/stripe'
import { headers } from 'next/headers'
import type Stripe from 'stripe'
import { SUBSCRIPTIONS_ENABLED } from '@/config/features'

export async function POST(request: Request) {
  // TEMPORARILY DISABLED: Subscription functionality retained for future use.
  if (!SUBSCRIPTIONS_ENABLED) return new Response('Subscriptions are turned off.', { status: 410 })

  const body = await request.text()
  const signature = (await headers()).get('Stripe-Signature') ?? ''

  let event: Stripe.Event

  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET || ''
    )
  } catch (err) {
    return new Response(
      `Webhook Error: ${
        err instanceof Error ? err.message : 'Unknown Error'
      }`,
      { status: 400 }
    )
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session
    const userId = session.metadata?.userId

    if (userId) {
      const subscription =
        await stripe.subscriptions.retrieve(
          session.subscription as string
        )

      await db.user.update({
        where: {
          id: userId,
        },
        data: {
          stripeSubscriptionId: subscription.id,
          stripeCustomerId: subscription.customer as string,
          stripePriceId: subscription.items.data[0]?.price.id,
          stripeCurrentPeriodEnd: new Date(
            subscription.current_period_end * 1000
          ),
        },
      })
    }
  }

  // renewals: the invoice has no userId, so the user is found by subscription
  if (event.type === 'invoice.payment_succeeded') {
    const invoice = event.data.object as Stripe.Invoice

    if (invoice.subscription) {
      const subscription =
        await stripe.subscriptions.retrieve(
          invoice.subscription as string
        )

      // matches nobody for the first invoice if it arrives before checkout completes
      await db.user.updateMany({
        where: {
          stripeSubscriptionId: subscription.id,
        },
        data: {
          stripePriceId: subscription.items.data[0]?.price.id,
          stripeCurrentPeriodEnd: new Date(
            subscription.current_period_end * 1000
          ),
        },
      })
    }
  }

  return new Response(null, { status: 200 })
}