import { createDonationSession, isConfigured, isDonationAmount } from '@/lib/donations'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'

/** Starts a one-time donation. Needs no sign-in: anyone may give. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { amount?: unknown } | null
  if (!isDonationAmount(body?.amount)) {
    return Response.json({ error: 'Choose one of the listed amounts.' }, { status: 400 })
  }
  if (!isConfigured()) {
    return Response.json({ error: 'Donations are not set up yet.' }, { status: 503 })
  }

  try {
    const user = await getKindeServerSession().getUser()
    const url = await createDonationSession(body.amount, user?.id)
    if (!url) throw new Error('Stripe gave no address')
    return Response.json({ url })
  } catch (error) {
    console.error('Could not start a donation:', error instanceof Error ? error.message : error)
    return Response.json({ error: 'Could not open the payment page. Please try again.' }, { status: 502 })
  }
}
