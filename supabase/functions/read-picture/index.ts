/**
 * Reading a picture with Google Cloud Vision, for somebody signed in.
 *
 * HERE AND NOT IN THE BROWSER because it holds the owner's Google key, and a
 * key in a web page belongs to whoever opens the page.
 *
 * Nothing is kept: the picture goes to Google, the words come back, and the
 * only thing written down is one more on this month's count.
 *
 * Set up:  supabase secrets set GOOGLE_VISION_KEY=…
 * Deploy:  supabase functions deploy read-picture
 * Off:     supabase secrets unset GOOGLE_VISION_KEY
 */

// @ts-expect-error — Deno resolves this at deploy time; the app never builds it.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.116.0'

import { PICTURE_BUCKET, overLimit } from '../_shared/ratelimit.ts'
import { serverKey } from '../_shared/serverKey.ts'
import { FREE_READS, answer } from './rules.ts'

declare const Deno: { env: { get(name: string): string | undefined }; serve?: (handler: (request: Request) => Promise<Response>) => void }

const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serverKey(Deno.env.get('SUPABASE_SECRET_KEYS'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')), {
  auth: { persistSession: false },
})

const HEADERS = {
  // The token in the request is the authorisation, not where it came from.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
}

/** Raised only by somebody who means to pay for what is over the free ones. */
const limit = Number(Deno.env.get('GOOGLE_VISION_MONTHLY_LIMIT') ?? FREE_READS)

const count = async (name: string, args: Record<string, unknown> = {}): Promise<number | null> => {
  const { data, error } = await admin.rpc(name, args)
  if (error !== null) throw new Error('the count could not be reached')
  return data as number | null
}

Deno.serve?.(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: HEADERS })
  const said = await answer(request, {
    personOf: async (token) => {
      const { data } = await admin.auth.getUser(token)
      const user = data?.user
      const company = user?.app_metadata?.company_id
      if (company === undefined) return null
      const { data: row } = await admin.from('users').select('role').eq('id', user.id).eq('company_id', company).maybeSingle()
      // The token says one thing for an hour after somebody was let go.
      return row === null ? null : { user: user.id as string, company: company as string, owner: row.role === 'owner' }
    },
    isOn: async (company) => {
      const { data, error } = await admin.from('picture_switch').select('enabled').eq('company_id', company).maybeSingle()
      if (error !== null) throw new Error('the switch could not be reached')
      return data?.enabled !== false
    },
    turn: async ({ company, user }, on) => {
      const { error } = await admin
        .from('picture_switch')
        .upsert({ company_id: company, enabled: on, changed_by: user, changed_at: new Date().toISOString() })
      if (error !== null) throw new Error('the switch could not be reached')
    },
    key: Deno.env.get('GOOGLE_VISION_KEY'),
    limit: Number.isFinite(limit) ? limit : FREE_READS,
    take: (most) => count('take_picture_read', { p_limit: most }),
    giveBack: async () => void (await count('give_back_picture_read')),
    used: async () => (await count('picture_reads_used')) ?? 0,
    tooOften: (user) => overLimit(admin, PICTURE_BUCKET, user),
    fetch,
  }).catch(() => {
    // No count, no asking: it is the only thing that keeps this free.
    return { ok: false, reason: 'failed' } as const
  })
  return new Response(JSON.stringify(said), { headers: { ...HEADERS, 'content-type': 'application/json' } })
})
