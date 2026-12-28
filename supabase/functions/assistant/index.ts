/**
 * The assistant's half on the server, for somebody signed in.
 *
 * HERE AND NOT IN THE BROWSER because it holds the key, and because what it may
 * spend is decided here. It keeps nothing of a conversation: the browser holds
 * it and sends it each time.
 *
 * Set up:  docs/deploy/assistant.md
 * Deploy:  supabase functions deploy assistant
 * Off:     supabase secrets unset ANTHROPIC_API_KEY
 */

// @ts-expect-error — Deno resolves this at deploy time; the app never builds it.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.116.0'
// @ts-expect-error — the same.
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0'

import { ASSISTANT_BUCKET, overLimit } from '../_shared/ratelimit.ts'
import { serverKey } from '../_shared/serverKey.ts'
import { USUAL_LIMIT, answer, pricesFrom, type Answered } from './rules.ts'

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

const key = Deno.env.get('ANTHROPIC_API_KEY') ?? ''
const model = Deno.env.get('ASSISTANT_MODEL') ?? ''
const prices = pricesFrom(Deno.env.get('ASSISTANT_PRICES'))
const dollars = Number(Deno.env.get('ASSISTANT_MONTHLY_USD') ?? USUAL_LIMIT)
const limit = Math.round((Number.isFinite(dollars) && dollars >= 0 ? dollars : USUAL_LIMIT) * 1_000_000)

/** Inside what the platform allows one request, and never tried twice: each try is paid for. */
const WAIT_MS = 120_000
const claude = key === '' ? null : new Anthropic({ apiKey: key, maxRetries: 0, timeout: WAIT_MS })

const call = async <T,>(name: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await admin.rpc(name, args)
  if (error !== null) throw new Error('the count could not be reached')
  return data as T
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
    missing: [
      ...(key === '' ? ['ANTHROPIC_API_KEY'] : []),
      ...(model === '' ? ['ASSISTANT_MODEL'] : []),
      ...(prices === null ? ['ASSISTANT_PRICES'] : []),
    ],
    model,
    prices: prices ?? { read: 0, written: 0, kept: 0, reread: 0 },
    limit,
    take: (company, most) => call<string | null>('take_assistant_spend', { p_company: company, p_micros: most, p_limit: limit }),
    settle: (company, month, taken, cost) => call('settle_assistant_spend', { p_company: company, p_month: month, p_taken: taken, p_cost: cost }),
    spent: async (company) => Number(await call('assistant_spent', { p_company: company })),
    isOn: async (company) => {
      const { data, error } = await admin.from('assistant_switch').select('enabled').eq('company_id', company).maybeSingle()
      if (error !== null) throw new Error('the switch could not be reached')
      return data?.enabled !== false
    },
    turn: async ({ company, user }, on) => {
      const { error } = await admin
        .from('assistant_switch')
        .upsert({ company_id: company, enabled: on, changed_by: user, changed_at: new Date().toISOString() })
      if (error !== null) throw new Error('the switch could not be reached')
    },
    tooOften: (user) => overLimit(admin, ASSISTANT_BUCKET, user),
    ask: async (asked) => {
      try {
        return (await claude.beta.messages.create(asked)) as Answered
      } catch (cause) {
        // An answer with a number on it is a no, and is not charged for.
        const status = cause instanceof Anthropic.APIError ? (cause as { status?: number }).status : undefined
        console.warn('The assistant was not answered:', status ?? 'no answer')
        if (status === undefined) throw cause
        return 'refused'
      }
    },
  }).catch(() => {
    // No count, no asking: it is the only thing standing in front of the bill.
    return { ok: false, reason: 'failed' } as const
  })
  return new Response(JSON.stringify(said), { headers: { ...HEADERS, 'content-type': 'application/json' } })
})
