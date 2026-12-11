// The models a user can pick between. Exact versions, so that the name shown is
// the model that answered (a "latest" address moves on by itself).

export const MODELS = {
  fast: {
    id: 'gemini-3.5-flash-lite',
    label: 'Fast',
    name: 'Gemini 3.5 Flash-Lite',
    shortName: '3.5 Flash-Lite',
    about: 'Quick, for everyday questions',
  },
  smart: {
    id: 'gemini-3.8-flash',
    label: 'Smart',
    name: 'Gemini 3.8 Flash',
    shortName: '3.8 Flash',
    about: 'Slower, better at hard ones. Smaller free limit.',
  },
} as const

export type ModelChoice = keyof typeof MODELS

// not in the list to pick from: it steps in when neither of those can answer.
// It has a free limit of its own.
export const BACKUP_MODEL = {
  id: 'gemini-3.1-flash-lite',
  label: 'Backup',
  name: 'Gemini 3.1 Flash-Lite',
} as const

export type AnsweringModel = ModelChoice | 'backup'

export const isModelChoice = (value: unknown): value is ModelChoice =>
  value === 'fast' || value === 'smart'
