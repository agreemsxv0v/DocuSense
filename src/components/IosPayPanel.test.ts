// @vitest-environment node
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NOT_CONFIRMED, THANK_YOU } from '@/config/donations'
import { upiAppLink, IOS_UPI_APPS } from '@/lib/upi'
import IosPayPanel, { NOT_OPENED } from './IosPayPanel'

const payee = { id: 'agreem@okbank', name: 'DocuSense' }
const html = (qr = '') => renderToStaticMarkup(createElement(IosPayPanel, { payee, amount: 99, qr, onChange: () => {} }))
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
