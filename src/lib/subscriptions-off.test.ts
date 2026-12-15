// The subscription code stays in the project but is switched off. These tests hold both:
// it cannot be started, and it is still there to be switched on.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ retrieve: vi.fn(), constructEvent: vi.fn(), findFirst: vi.fn(), redirect: vi.fn() }))

vi.mock('@/config/features', () => ({ SUBSCRIPTIONS_ENABLED: false }))
vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({
  getKindeServerSession: () => ({ getUser: async () => ({ id: 'u1' }) }),
}))
vi.mock('@/db', () => ({ db: { user: { findFirst: m.findFirst } } }))
vi.mock('stripe', () => ({
  default: class {
    subscriptions = { retrieve: m.retrieve }
    webhooks = { constructEvent: m.constructEvent }
  },
}))
vi.mock('next/headers', () => ({ headers: () => ({ get: () => 'signature' }) }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    m.redirect(to)
    throw new Error('redirected')
  },
}))

import { getUserSubscriptionPlan } from './stripe'

const root = path.resolve(__dirname, '../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? sourceFiles(full) : /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [full] : []
  })

beforeEach(() => vi.clearAllMocks())

describe('subscriptions are switched off', () => {
  it('gives everyone the Free plan, with its limits, without the database or Stripe', async () => {
    const plan = await getUserSubscriptionPlan()

    expect(plan).toMatchObject({ name: 'Free', isSubscribed: false, pagesPerPdf: 25, charsPerFile: 500_000 })
    expect(m.findFirst).not.toHaveBeenCalled()
    expect(m.retrieve).not.toHaveBeenCalled()
  })

  it('answers 410 to the subscription webhook without reading it', async () => {
    const { POST } = await import('@/app/api/webhooks/stripe/route')
    const response = await POST(new Request('http://localhost', { method: 'POST', body: '{}' }))

    expect(response.status).toBe(410)
    expect(m.constructEvent).not.toHaveBeenCalled()
  })

  it('sends the old pricing and billing pages to the support page', async () => {
    const pricing = (await import('@/app/pricing/page')).default
    const billing = (await import('@/app/dashboard/billing/page')).default

    await expect(pricing()).rejects.toThrow('redirected')
    await expect(billing()).rejects.toThrow('redirected')
    expect(m.redirect.mock.calls).toEqual([['/support'], ['/support']])
  }, 30_000)

  it('has no link to the pricing page left on the screens, nor to billing but the one for subscribers', () => {
    for (const file of sourceFiles(path.join(root, 'src'))) {
      if (/[\\/]pricing[\\/]/.test(file) || /[\\/]billing[\\/]/.test(file)) continue
      const text = read(path.relative(root, file))
      expect(text, file).not.toMatch(/href=["'{`]*\/pricing/)
      // a person with a subscription (nobody, while it is off) is sent to billing from the account menu only
      if (!file.endsWith('UserAccountNav.tsx')) expect(text, file).not.toMatch(/href=["'{`]*\/dashboard\/billing/)
    }
  })

  it('cannot start a subscription checkout from the server either', () => {
    const trpc = read('src/trpc/index.ts')
    const start = trpc.indexOf('createStripeSession: privateProcedure')

    expect(trpc.slice(start, start + 400)).toMatch(/if \(!SUBSCRIPTIONS_ENABLED\) throw new TRPCError/)
  })
})

describe('the subscription code is still there', () => {
  it.each([
    'src/lib/stripe.ts',
    'src/config/stripe.ts',
    'src/components/UpgradeButton.tsx',
    'src/components/BillingForm.tsx',
    'src/app/pricing/page.tsx',
    'src/app/dashboard/billing/page.tsx',
    'src/app/api/webhooks/stripe/route.ts',
  ])('%s', (file) => expect(existsSync(path.join(root, file))).toBe(true))

  it('keeps its checkout, webhook handling and the user fields', () => {
    expect(read('src/trpc/index.ts')).toContain('stripe.checkout.sessions.create')
    expect(read('src/app/api/webhooks/stripe/route.ts')).toContain('invoice.payment_succeeded')
    expect(read('prisma/schema.prisma')).toContain('stripeSubscriptionId')
  })
})

describe('donations are by UPI, apart from Stripe', () => {
  it('have no Stripe endpoint, no donation table, and no use of the subscription code', () => {
    expect(existsSync(path.join(root, 'src/app/api/donations'))).toBe(false)
    expect(existsSync(path.join(root, 'src/app/api/webhooks/donations'))).toBe(false)
    expect(read('prisma/schema.prisma')).not.toMatch(/Donation/)

    for (const file of ['src/lib/upi.ts', 'src/components/DonateForm.tsx', 'src/app/support/page.tsx', 'src/config/donations.ts']) {
      expect(read(file), file).not.toMatch(/stripe|SUBSCRIPTIONS_ENABLED|getUserSubscriptionPlan|createStripeSession/i)
    }
  })
})
