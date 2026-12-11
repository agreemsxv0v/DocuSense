/**
 * Where to go after sign-in. The link can be written by anyone, so only the new
 * chat page and pages under the dashboard are followed, and anything else goes
 * to the dashboard.
 */
export const afterSignIn = (origin: string | null) =>
  origin && /^(chat|dashboard(\/[\w-]+)*)$/.test(origin) ? `/${origin}` : '/dashboard'
