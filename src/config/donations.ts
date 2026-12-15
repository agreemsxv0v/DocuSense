/** The amounts people can give, in rupees. The server accepts only these. */
export const DONATION_AMOUNTS = [49, 99, 199] as const

export type DonationAmount = (typeof DONATION_AMOUNTS)[number]

export const DONATION_CURRENCY = 'inr'
export const DEFAULT_DONATION: DonationAmount = 99
