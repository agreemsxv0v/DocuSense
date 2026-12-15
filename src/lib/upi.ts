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
