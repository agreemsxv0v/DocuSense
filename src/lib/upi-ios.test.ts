// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { DONATION_AMOUNTS } from '@/config/donations'
import { IOS_UPI_APPS, isIos, platformOf, upiAppLink, upiLink } from './upi'

const payee = { id: 'agreem@okbank', name: 'DocuSense' }
const [gpay, phonepe, paytm] = IOS_UPI_APPS

describe('the links for each UPI app on an iPhone', () => {
  it('start with the address of each app', () => {
    expect(upiAppLink(payee, 49, gpay)).toMatch(/^gpay:\/\/upi\/pay\?/)
    expect(upiAppLink(payee, 49, phonepe)).toMatch(/^phonepe:\/\/pay\?/)
    expect(upiAppLink(payee, 49, paytm)).toMatch(/^paytmmp:\/\/upi\/pay\?/)
  })

  it('are exactly this for ₹49', () => {
    const rest = '?pa=agreem%40okbank&pn=DocuSense&am=49.00&cu=INR&tn=Support%20DocuSense'
    expect(upiAppLink(payee, 49, gpay)).toBe('gpay://upi/pay' + rest)
    expect(upiAppLink(payee, 49, phonepe)).toBe('phonepe://pay' + rest)
    expect(upiAppLink(payee, 49, paytm)).toBe('paytmmp://upi/pay' + rest)
  })

  it.each(DONATION_AMOUNTS)('carry the payee, ₹%s, INR and the note, as the generic link does', (amount) => {
    const generic = new URL(upiLink(payee, amount)).searchParams

    for (const app of IOS_UPI_APPS) {
      const params = new URL(upiAppLink(payee, amount, app)).searchParams
      expect(Object.fromEntries(params), app.name).toEqual(Object.fromEntries(generic))
      expect(params.get('am')).toBe(`${amount}.00`)
      expect(params.get('cu')).toBe('INR')
      expect(params.get('pa')).toBe('agreem@okbank')
      expect(params.get('tn')).toBe('Support DocuSense')
    }
  })

  it('give a different link for each amount', () => {
    for (const app of IOS_UPI_APPS) {
      expect(new Set(DONATION_AMOUNTS.map((a) => upiAppLink(payee, a, app))).size).toBe(3)
    }
  })

  it('never use the generic upi:// link, which an iPhone gives to WhatsApp', () => {
    for (const app of IOS_UPI_APPS) expect(app.prefix.startsWith('upi:')).toBe(false)
  })

  it('cannot be extended through the payee name', () => {
    const params = new URL(upiAppLink({ id: 'a.b@ok', name: 'Doc&am=1' }, 99, gpay)).searchParams
    expect(params.getAll('am')).toEqual(['99.00'])
  })

  it('are three apps, with their names', () => {
    expect(IOS_UPI_APPS.map((app) => app.name)).toEqual(['Google Pay', 'PhonePe', 'Paytm'])
  })
})

describe('which platform', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
  const ipad = 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15'
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15'
  const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36'
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36'

  it.each([
    ['an iPhone', iphone, 5, 'ios'],
    ['an iPad', ipad, 5, 'ios'],
    ['an iPad that says it is a Mac', mac, 5, 'ios'],
    ['a Mac', mac, 0, 'desktop'],
    ['an Android phone', android, 5, 'android'],
    ['a Windows computer', windows, 0, 'desktop'],
    ['a Windows touch screen', windows, 10, 'desktop'],
    ['nothing', '', 0, 'desktop'],
  ])('%s is %s', (_name, agent, touch, platform) => expect(platformOf(agent, touch)).toBe(platform))

  it('keeps Android on the generic link and chooser: it is not iOS', () => {
    expect(isIos(android, 5)).toBe(false)
  })
})
