// Donations by UPI. The app only builds the payment link; it never learns whether a
// payment was made, so nothing is ever marked as paid.

import { DONATION_NOTE, type DonationAmount } from '@/config/donations'

const DEFAULT_NAME = 'DocuSense'

// name@bank: letters, digits, dots, dashes and underscores before the @
const UPI_ID = /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$/

export type UpiPayee = { id: string; name: string }

/** The payee from the environment, or null when no valid UPI ID is set. */
export const payeeFromEnv = (
  id = process.env.NEXT_PUBLIC_UPI_ID,
  name = process.env.NEXT_PUBLIC_UPI_NAME
): UpiPayee | null => {
  const trimmed = id?.trim()
  if (!trimmed || !UPI_ID.test(trimmed)) return null
  return { id: trimmed, name: name?.trim() || DEFAULT_NAME }
}

/** A upi://pay link with the amount filled in. Spaces are %20, as UPI apps expect. */
export const upiLink = (payee: UpiPayee, amount: DonationAmount) =>
  'upi://pay?' +
  [
    ['pa', payee.id],
    ['pn', payee.name],
    ['am', amount.toFixed(2)],
    ['cu', 'INR'],
    ['tn', DONATION_NOTE],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value!)}`)
    .join('&')

/** Phones and tablets can open a UPI app; other devices show a QR code to scan instead. */
export const canOpenUpiApp = (userAgent: string) => /Android|iPhone|iPad|iPod/i.test(userAgent)

/**
 * iPhones have no app chooser for upi://pay: the link opens whichever app claimed it, often
 * WhatsApp. So on iPhone each UPI app gets its own link: the same link with "upi://pay"
 * swapped for the app's own address (the parameters stay as they are).
 *
 * Where each address comes from (checked December 2026):
 * - Google Pay: gpay://upi/pay, in Google's own iOS guide (developers.google.com/pay/india/api/ios).
 * - PhonePe: phonepe://pay, in the iOS guides of Razorpay, Cashfree and Airwallex. PhonePe's own
 *   documentation does not give it.
 * - Paytm: paytmmp://upi/pay, in the guides of Razorpay and Airwallex. Cashfree writes
 *   paytmmp://pay, and Paytm's own documentation gives none. Try it on a phone before relying on it.
 */
export const IOS_UPI_APPS = [
  { id: 'gpay', name: 'Google Pay', prefix: 'gpay://upi/pay' },
  { id: 'phonepe', name: 'PhonePe', prefix: 'phonepe://pay' },
  { id: 'paytm', name: 'Paytm', prefix: 'paytmmp://upi/pay' },
] as const

export type IosUpiApp = (typeof IOS_UPI_APPS)[number]

const GENERIC_PREFIX = 'upi://pay'

/** The payment link for one app: the generic link with the app's own address in front. */
export const upiAppLink = (payee: UpiPayee, amount: DonationAmount, app: IosUpiApp) =>
  app.prefix + upiLink(payee, amount).slice(GENERIC_PREFIX.length)

/** An iPhone, an iPod or an iPad, including an iPad that says it is a Mac. */
export const isIos = (userAgent: string, maxTouchPoints = 0) =>
  /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)

export type Platform = 'ios' | 'android' | 'desktop'

export const platformOf = (userAgent: string, maxTouchPoints = 0): Platform =>
  isIos(userAgent, maxTouchPoints) ? 'ios' : /Android/i.test(userAgent) ? 'android' : 'desktop'
