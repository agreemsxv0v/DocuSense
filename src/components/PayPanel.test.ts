// @vitest-environment node
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NOT_CONFIRMED, THANK_YOU } from '@/config/donations'
import { upiAppLink, upiLink, IOS_UPI_APPS, type Platform } from '@/lib/upi'
import PayPanel, { NOT_OPENED, NOT_OPENED_ANDROID } from './PayPanel'

const payee = { id: 'agreem@okbank', name: 'DocuSense' }
const panel = (platform: Platform, qr = '') =>
  renderToStaticMarkup(createElement(PayPanel, { payee, amount: 99, qr, platform, onChange: () => {} }))
const html = (qr = '') => panel('ios', qr)
const unescape = (text: string) => text.replace(/&amp;/g, '&')

describe('the iPhone payment panel', () => {
  it('has a button for each of the three apps, linking to that app with the chosen amount', () => {
    const page = unescape(html())

    for (const app of IOS_UPI_APPS) {
      expect(page).toContain(`href="${upiAppLink(payee, 99, app)}"`)
      expect(page).toContain(`>${app.name}</a>`)
    }
    expect(page).toContain('am=99.00')
  })

  it('has no link that the iPhone would give to WhatsApp', () => {
    expect(unescape(html())).not.toMatch(/href="upi:/)
  })

  it('keeps the UPI ID, a way to copy it and, when it is ready, the QR code', () => {
    expect(html()).toContain('agreem@okbank')
    expect(html()).toContain('Copy UPI ID')
    expect(html()).not.toContain('<img')
    expect(html('data:image/png;base64,AAAA')).toContain('<img src="data:image/png;base64,AAAA"')
  })

  it('puts the apps in one dropdown, and the QR code and ID in another, both closed at first', () => {
    const page = html()

    expect(page.match(/<details/g)).toHaveLength(2)
    expect(page).not.toMatch(/<details[^>]* open/)
    expect(page).toContain('Pay with a UPI app')
    expect(page).toContain('QR code or UPI ID')
    // the apps are inside the first dropdown
    const first = page.slice(page.indexOf('<details'), page.indexOf('</details>'))
    for (const app of IOS_UPI_APPS) expect(first).toContain(`>${app.name}</a>`)
  })

  it('shows the amount and a way to change it', () => {
    expect(html()).toContain('₹99')
    expect(html()).toContain('Change amount')
  })

  it('says only that payments are not confirmed, and never that one was made', () => {
    const page = html()

    expect(page).toContain(THANK_YOU)
    expect(page).toContain(NOT_CONFIRMED)
    expect(page).not.toMatch(/payment (was|is) (received|confirmed|successful)|receipt for|paid successfully/i)
  })

  it('does not show the "nothing opened" message before an app is tapped, and words it as a fallback', () => {
    expect(html()).not.toContain(NOT_OPENED)
    expect(NOT_OPENED).toMatch(/may not be installed/)
    expect(NOT_OPENED).toMatch(/QR code/)
    expect(NOT_OPENED).toMatch(/UPI ID/)
  })
})

describe('the same panel on Android and on a computer', () => {
  const link = (platform: Platform) => unescape(panel(platform))

  it('Android: one button to the generic UPI link, so that its own app chooser is used, and no app list', () => {
    const page = link('android')

    expect(page).toContain(`href="${upiLink(payee, 99)}"`)
    expect(page).toContain('Pay with a UPI app')
    for (const app of IOS_UPI_APPS) expect(page).not.toContain(`>${app.name}</a>`)
    expect(page).not.toMatch(/gpay:|phonepe:|paytmmp:/)
  })

  it('Android: the QR code and ID are folded away, as on an iPhone', () => {
    expect(panel('android')).not.toMatch(/<details[^>]* open/)
    expect(panel('android')).toContain('agreem@okbank')
  })

  it('computer: the QR code is open, and there is no button for an app', () => {
    const page = panel('desktop', 'data:image/png;base64,AAAA')

    expect(page).toMatch(/<details[^>]* open/)
    expect(page).toContain('<img src="data:image/png;base64,AAAA"')
    expect(page).toContain('Scan with a UPI app on your phone')
    expect(page).not.toContain('Pay with a UPI app')
    expect(page).not.toMatch(/href="(upi|gpay|phonepe|paytmmp):/)
  })

  it.each(['ios', 'android', 'desktop'] as const)('%s: shows the amount, the thanks and no claim of a payment', (platform) => {
    const page = panel(platform)

    expect(page).toContain('₹99')
    expect(page).toContain(THANK_YOU)
    expect(page).toContain(NOT_CONFIRMED)
    expect(page).toContain('Change amount')
    expect(page).not.toMatch(/payment (was|is) (received|confirmed|successful)|receipt for|paid successfully/i)
  })

  it('has a "nothing opened" message for Android too, with the same ways out', () => {
    expect(NOT_OPENED_ANDROID).toMatch(/UPI ID/)
    expect(NOT_OPENED_ANDROID).toMatch(/QR code/)
    expect(NOT_OPENED_ANDROID).not.toBe(NOT_OPENED)
  })
})
