// Whether a file is a resume, to offer the job match only there. Worked out from
// the words alone, as asking the model every time a file is opened would use up
// the free limit.

// longer than any resume, so a handbook that mentions all of these is left out
const MAX_LENGTH = 30_000

const NAMED_SO = /(^|[^a-z])(resume|résumé|cv|curriculum[ _-]?vitae)([^a-z]|$)/i

const CONTACT = /[\w.+-]+@[\w-]+\.[\w.]+|(\+\d{1,3}[ -]?)?\d{5}[ -]?\d{5}|linkedin/i
const EDUCATION = /education|academic (background|qualification)|qualifications/i
const SKILLS = /skills|technologies|competencies/i
const WORK = /(work|professional) experience|experience|employment|internship|projects/i

export const looksLikeResume = (text: string, fileName: string) => {
  if (NAMED_SO.test(fileName.replace(/\.\w+$/, ''))) return true
  if (text.length > MAX_LENGTH) return false
  return [CONTACT, EDUCATION, SKILLS, WORK].every((sign) => sign.test(text))
}
