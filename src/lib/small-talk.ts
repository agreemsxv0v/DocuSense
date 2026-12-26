// A greeting or a thank-you needs no document and no model: answering it here is
// instant and uses none of the free limit. Only a message that is nothing else.

const GREETING = /^(h+i+|h+e+y+|h+e+l+o+|hlo+|good (morning|afternoon|evening))( there)?[\s!.,]*$/i
const THANKS = /^(thanks?( you)?( so much| a lot| very much)?|thank u|thanx|thx|ty)[\s!.,]*$/i

export const smallTalkReply = (message: string, isMultiFile = false) => {
  const text = message.trim()
  const documents = isMultiFile ? 'files' : 'document'
  // true of any file, also one still being prepared for search
  if (GREETING.test(text)) return `Hi! I'm DocuSense. What would you like to know about your ${documents}?`
  if (THANKS.test(text)) return `You're welcome! I'm here if you have more questions about your ${documents}.`
  return null
}
