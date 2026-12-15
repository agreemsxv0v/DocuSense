/** The amounts people can give, in rupees. */
export const DONATION_AMOUNTS = [49, 99, 199] as const

export type DonationAmount = (typeof DONATION_AMOUNTS)[number]

export const DEFAULT_DONATION: DonationAmount = 99

/** Shown in the UPI app as the reason for the payment. */
export const DONATION_NOTE = 'Support DocuSense'

export const THANK_YOU =
  'Thank you for supporting DocuSense! If you have completed your UPI payment, we truly appreciate your contribution.'

export const NOT_CONFIRMED =
  'Payments are made in your UPI app and DocuSense does not receive confirmation of them, so nothing here is a receipt.'
