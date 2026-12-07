export type ChatStep = 'reading' | 'opening' | 'searching' | 'preparing' | 'writing'

/** One line of the reply from /api/message */
export type ChatEvent = { step: ChatStep } | { text: string } | { error: string }
  /** "full", or "rag:8" when 8 passages were searched out */
  | { retrieval: string }

/** What a conversation is about: one file, or a chat covering several. */
export type ChatTarget = { fileId: string } | { chatId: string }
