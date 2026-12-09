/**
 * Where to go after sign-in. The link can be written by anyone, so only
 * pages under the dashboard are followed, and anything else goes to the dashboard.
 */
export const afterSignIn = (origin: string | null) =>
  origin && /^dashboard(\/[\w-]+)*$/.test(origin) ? `/${origin}` : '/dashboard'
