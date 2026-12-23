/**
 * The first thing to arrive, and small so that it is: it starts the database
 * and the app at the same moment, instead of one after the other.
 * `tools/ahead.ts` tells the browser about both before this has even run.
 */
import './index.css'

import { startEarly } from './data/sqlite/worker'

const env = import.meta.env
// Only where the records are kept here, and never for a customer with a link.
if (
  env.VITE_SHOWCASE !== '1' &&
  (env.VITE_SUPABASE_URL ?? '') === '' &&
  !/^\/(accept|sign)\//.test(globalThis.location.pathname)
) {
  startEarly()
}

void import('./main')
