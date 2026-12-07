export type ChatStep = 'reading' | 'opening' | 'searching' | 'preparing' | 'writing'

/** One line of the reply from /api/message */
export type ChatEvent = { step: ChatStep } | { text: string } | { error: string }
