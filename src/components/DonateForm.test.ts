// @vitest-environment node
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOT_CONFIRMED, THANK_YOU } from '@/config/donations'

// The page as the server first sends it, before anything is clicked.
const render = async () => {
  vi.resetModules()
  const { default: DonateForm } = await import('./DonateForm')
  return renderToStaticMarkup(createElement(DonateForm))
}

describe('the donation form', () => {
  beforeEach(() => vi.unstubAllEnvs())
  afterEach(() => vi.unstubAllEnvs())

  it('is switched off, and says so, when no UPI ID is set', async () => {
    vi.stubEnv('NEXT_PUBLIC_UPI_ID', '')
    const html = await render()

    expect(html).toContain('Donations are not set up yet.')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[^]*Support DocuSense/)
  })

  it('is switched off for an ID that is not a UPI ID', async () => {
    vi.stubEnv('NEXT_PUBLIC_UPI_ID', 'not a upi id')

    expect(await render()).toContain('Donations are not set up yet.')
  })

  it('offers the three amounts, ₹99 selected, and an active button when a UPI ID is set', async () => {
    vi.stubEnv('NEXT_PUBLIC_UPI_ID', 'agreem@okbank')
    const html = await render()

    expect(html).not.toContain('not set up')
    for (const amount of ['₹49', '₹99', '₹199']) expect(html).toContain(amount)
    expect(html).toMatch(/aria-checked="true"[^>]*>₹99/)
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>[^]*Support DocuSense/)
  })

  it('shows no thanks, no code and no receipt before anyone has clicked, and says payments are not confirmed', async () => {
    vi.stubEnv('NEXT_PUBLIC_UPI_ID', 'agreem@okbank')
    const html = await render()

    expect(html).not.toContain(THANK_YOU)
    expect(html).not.toContain('<img')
    expect(html).toContain(NOT_CONFIRMED)
  })

  it('says only that thanks go to those who have paid, never that a payment was received', () => {
    expect(THANK_YOU).toBe(
      'Thank you for supporting DocuSense! If you have completed your UPI payment, we truly appreciate your contribution.'
    )
    expect(THANK_YOU).not.toMatch(/received|confirmed|successful|receipt/i)
  })
})
