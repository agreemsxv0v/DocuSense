// @vitest-environment node
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import QRCode from 'qrcode'
import { describe, expect, it } from 'vitest'
import { DONATION_AMOUNTS } from '@/config/donations'
import { canOpenUpiApp, payeeFromEnv, upiLink } from './upi'

const payee = { id: 'agreem@okbank', name: 'DocuSense' }

/** Reads a QR code image back, as a phone would. */
const scan = async (text: string) => {
  const png = PNG.sync.read(Buffer.from((await QRCode.toDataURL(text, { margin: 1, width: 240, errorCorrectionLevel: 'M' })).split(',')[1]!, 'base64'))
  return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data
}

describe('the UPI link', () => {
  it.each(DONATION_AMOUNTS)('for ₹%s has the payee, the amount, INR and a note', (amount) => {
    const url = new URL(upiLink(payee, amount))

    expect(url.protocol).toBe('upi:')
    expect(url.hostname).toBe('pay')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      pa: 'agreem@okbank', pn: 'DocuSense', am: `${amount}.00`, cu: 'INR', tn: 'Support DocuSense',
    })
  })

  it('is exactly this for ₹49', () => {
    expect(upiLink(payee, 49)).toBe('upi://pay?pa=agreem%40okbank&pn=DocuSense&am=49.00&cu=INR&tn=Support%20DocuSense')
  })

  it('writes spaces and symbols of the payee name so that the link cannot be broken or extended', () => {
    const url = new URL(upiLink({ id: 'a.b@ok', name: 'Doc & Sense&am=1' }, 99))

    expect(url.searchParams.get('pn')).toBe('Doc & Sense&am=1')
    expect(url.searchParams.getAll('am')).toEqual(['99.00'])
  })
})

describe('the QR code', () => {
  it.each(DONATION_AMOUNTS)('for ₹%s holds the same link, when it is scanned', async (amount) => {
    expect(await scan(upiLink(payee, amount))).toBe(upiLink(payee, amount))
  })

  it('differs with the amount', async () => {
    const codes = await Promise.all(DONATION_AMOUNTS.map((a) => QRCode.toDataURL(upiLink(payee, a))))
    expect(new Set(codes).size).toBe(3)
  })
})

describe('the UPI ID from the environment', () => {
  it('is used with the name', () => {
    expect(payeeFromEnv('agreem@okbank', 'My Project')).toEqual({ id: 'agreem@okbank', name: 'My Project' })
  })

  it('has a default name, and ignores spaces around the values', () => {
    expect(payeeFromEnv('  agreem@okbank ', '  ')).toEqual({ id: 'agreem@okbank', name: 'DocuSense' })
  })

  it.each([undefined, '', '   ', 'agreem', '@okbank', 'agreem@', 'a b@okbank', 'agreem@ok bank', 'upi://pay?pa=x@y', 'x@y&am=1'])(
    'is not set up for %j',
    (id) => expect(payeeFromEnv(id, 'DocuSense')).toBeNull()
  )
})

describe('which device', () => {
  it.each([
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
    'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
  ])('opens the UPI app on %s', (agent) => expect(canOpenUpiApp(agent)).toBe(true))

  it.each([
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
    'Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0',
    '',
  ])('shows the QR code on %j', (agent) => expect(canOpenUpiApp(agent)).toBe(false))
})
