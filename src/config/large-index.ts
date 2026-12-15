// How a file too big to send whole is prepared for searching. Embedding is slow on the free tier
// (about 60 pieces a minute), so the file is usable after a first slice, and the rest follows.

/** Pieces embedded while the upload is processed, about a minute's worth. */
export const FIRST_SLICE = 60

/** Pieces that match the words of the latest question, embedded before the others. */
export const PRIORITY_PIECES = 40

/** A server request may run for 300 seconds; work in one request stops before that. */
export const REQUEST_BUDGET_MS = 240_000
/** After an answer has been sent, which shares its request's 300 seconds. */
export const AFTER_ANSWER_BUDGET_MS = 180_000

/** Someone holding the right to prepare a file loses it after this long without a sign of life. */
export const LEASE_MS = 90_000

/**
 * A file being prepared that has made no progress for this long has stopped (the server's own limit
 * is 5 minutes, and a batch may wait out a rate limit for about a minute).
 */
export const STUCK_PREPARING_MS = 2 * 60 * 1000

/**
 * The search index shows what was just saved after a few seconds. Whoever takes over from a holder
 * that has just stopped waits up to this long for the list of saved pieces to catch up with the count
 * that was saved, instead of embedding them again.
 */
export const LISTING_WAIT_MS = 15_000
export const LISTING_POLL_MS = 2_000
