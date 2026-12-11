// A question typed before its file was uploaded, carried over to the file's chat.

const key = (fileId: string) => `docusense-question-${fileId}`
const AFTER_SIGN_IN = 'docusense-after-sign-in'

// storage can be blocked, and losing either of these is only a small nuisance
const quietly = <T>(action: () => T): T | null => {
  try {
    return action()
  } catch {
    return null
  }
}

export const saveQuestion = (fileId: string, question: string) =>
  quietly(() => sessionStorage.setItem(key(fileId), question))

/** The waiting question, which is then forgotten so it is only asked once. */
export const takeQuestion = (fileId: string) =>
  quietly(() => {
    const question = sessionStorage.getItem(key(fileId))
    sessionStorage.removeItem(key(fileId))
    return question
  })

/** Remembers that a visitor was on the new chat page when asked to sign in. */
export const returnToChatAfterSignIn = () =>
  quietly(() => localStorage.setItem(AFTER_SIGN_IN, String(Date.now())))

/** True once, if that was within the last half hour. */
export const shouldReturnToChat = () =>
  quietly(() => {
    const since = Number(localStorage.getItem(AFTER_SIGN_IN))
    localStorage.removeItem(AFTER_SIGN_IN)
    return Date.now() - since < 30 * 60 * 1000
  }) ?? false
