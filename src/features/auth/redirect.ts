/**
 * Where an emailed link comes back to (§R, §C): the site the person is on, with
 * what the link was for, so the page it opens can say the right thing.
 *
 * The confirmation email once opened `localhost:3000`: nothing in the app said
 * where to return, so Supabase used the project's Site URL. The value must also
 * be on the project's list of allowed redirects, or Supabase quietly uses the
 * Site URL instead (`docs/deploy/sign-in.md`).
 */
import type { LinkFor } from './arrival'

export const authRedirectTo = (webOrigin: string, link: LinkFor): string => `${webOrigin}/?link=${link}`
