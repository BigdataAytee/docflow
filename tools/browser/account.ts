/**
 * An account, with nobody's server behind it: the app built for a project,
 * and a stand-in that keeps rows the way PostgREST does, in memory.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import type { BrowserContext, Page } from 'playwright'

export const PROJECT = 'https://records.example'
export const COMPANY = 'c0000000-0000-4000-8000-000000000001'
const USER = 'c0000000-0000-4000-8000-0000000000a1'

type Row = Record<string, unknown>
export type Tables = Record<string, Row[]>

/**
 * Its own folder, beside the ordinary build that the other suites open, and
 * built ONCE a run. Each suite used to build it for itself, into one folder,
 * at the same time: emptying it under each other, with every core busy.
 */
export function buildForAccount(): string {
  const cache = join(process.cwd(), 'node_modules', '.cache')
  // The suites are children of one run, so its number names the build.
  const run = process.ppid
  const out = join(cache, `site-account-${run}`)
  const ready = join(cache, `site-account-${run}.ready`)
  mkdirSync(cache, { recursive: true })
  try {
    // Whoever makes the folder is the one who builds.
    mkdirSync(out)
  } catch {
    const from = Date.now()
    while (!existsSync(ready)) {
      if (Date.now() - from > 50_000) throw new Error('the build for an account never finished')
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200)
    }
    return out
  }
  for (const old of readdirSync(cache)) {
    if (/^site-account/.test(old) && !old.startsWith(`site-account-${run}`) && !running(old)) rmSync(join(cache, old), { recursive: true, force: true })
  }
  execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], {
    // The test runner's own NODE_ENV would make this a build nobody is given.
    env: { ...process.env, NODE_ENV: 'production', VITE_SUPABASE_URL: PROJECT, VITE_SUPABASE_ANON_KEY: 'anon' },
    stdio: 'pipe',
  })
  writeFileSync(ready, '')
  return out
}

/** Whether the run that made this is still going. */
function running(name: string): boolean {
  try {
    return process.kill(Number(/\d+/.exec(name)?.[0] ?? Number.NaN), 0)
  } catch {
    return false
  }
}

const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }

type Auth = (path: string, method: string, body: Row, search: string) => { readonly body: unknown; readonly status?: number } | undefined

const sessionFor = (email: string, company: string | null) => {
  const expires = Math.floor(Date.now() / 1000) + 86_400
  const app_metadata = company === null ? {} : { company_id: company }
  const user = { id: USER, aud: 'authenticated', role: 'authenticated', email, app_metadata, user_metadata: {}, identities: [], created_at: '2026-01-01T00:00:00Z' }
  const token = `${part({ alg: 'none' })}.${part({ sub: USER, role: 'authenticated', exp: expires, app_metadata })}.x`
  return { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 86_400, expires_at: expires, user }
}

/** A table the database does not have, and every one the app asked for. */
export interface Absent {
  table: string | null
  readonly asked: Set<string>
}

/** Signed in before the first page opens, and every request answered here. */
export async function signedIn(
  context: BrowserContext,
  tables: Tables,
  functions: Readonly<Record<string, (body: unknown, method: string) => unknown>>,
  absent?: Absent,
): Promise<void> {
  const session = sessionFor('owner@example.com', COMPANY)
  await context.addInitScript((held) => localStorage.setItem('docflow.auth', held), JSON.stringify(session))
  await recordsServer(context, tables, functions, (path) => ({ body: path === 'user' ? session.user : session }), absent)
}

/** Supabase's sign-in for one address, as strict as the real one about order. */
export function signInServer() {
  const sent: { kind: 'email' | 'recovery'; token: string; redirect: string }[] = []
  let person: { email: string; password: string; confirmed: boolean } | null = null
  let company: string | null = null
  const refuse = (status: number, error_code: string) => ({ status, body: { code: status, error_code, msg: error_code } })
  const mail = (kind: 'email' | 'recovery', redirect: string): void => void sent.push({ kind, token: `t${sent.length + 1}`, redirect })
  const used = new Set<string>()
  const answer: Auth = (path, method, body, search) => {
    const redirect = new URLSearchParams(search).get('redirect_to') ?? ''
    const session = () => ({ body: sessionFor(person?.email ?? '', company) })
    if (path === 'settings') return { body: { external: { email: true } } }
    if (path === 'signup') {
      person = { email: String(body['email']), password: String(body['password']), confirmed: false }
      mail('email', redirect)
      return { body: session().body.user }
    }
    if (path === 'resend' || path === 'recover') {
      mail(path === 'resend' ? 'email' : 'recovery', redirect)
      return { body: {} }
    }
    if (path === 'verify') {
      const token = String(body['token_hash'])
      // Only the newest of its kind, once.
      const newest = sent.filter(({ kind }) => kind === body['type']).at(-1)?.token
      if (person === null || token !== newest || used.has(token)) return refuse(403, 'otp_expired')
      used.add(token)
      person.confirmed = true
      return session()
    }
    if (path === 'token' && search.includes('refresh_token')) return session()
    if (path === 'token') {
      if (person === null || person.password !== body['password']) return refuse(400, 'invalid_credentials')
      return person.confirmed ? session() : refuse(400, 'email_not_confirmed')
    }
    if (path === 'user' && method === 'PUT' && person !== null) person.password = String(body['password'])
    if (path === 'user') return { body: session().body.user }
    if (path === 'logout') return { body: {} }
    if (path === 'company') {
      company = COMPANY
      return { body: null }
    }
    return undefined
  }
  return {
    sent,
    answer,
    /** The newest email's link, as the template in `docs/deploy/sign-in.md` writes it. */
    link: (origin: string): string => {
      const last = sent.at(-1)
      return `${origin}/?link=${last?.kind === 'recovery' ? 'reset' : 'confirm'}&token_hash=${last?.token}&type=${last?.kind}`
    },
  }
}

export async function recordsServer(
  context: BrowserContext,
  tables: Tables,
  functions: Readonly<Record<string, (body: unknown, method: string) => unknown>>,
  auth: Auth,
  absent?: Absent,
): Promise<void> {
  let made = 0
  await context.route(`${PROJECT}/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const answer = (body: unknown, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const [, area, , name = ''] = url.pathname.split('/')
    if (area === 'auth') {
      const said = auth(url.pathname.split('/').at(-1) ?? '', method, (method === 'GET' ? {} : (request.postDataJSON() as Row | null)) ?? {}, url.search)
      return said === undefined ? answer({}, 404) : answer(said.body, said.status)
    }
    if (area === 'functions') {
      const run = functions[url.pathname.split('/')[3] ?? '']
      return run === undefined ? answer({}, 404) : answer(run(method === 'POST' ? request.postDataJSON() : undefined, method))
    }
    if (name === 'rpc' && url.pathname.endsWith('/create_company_for_new_user')) {
      const asked = request.postDataJSON() as Row
      auth('company', method, {}, '')
      const company = { id: COMPANY, version: 1, name: asked['p_name'], locale_region: asked['p_locale_region'], currency: asked['p_currency'], created_at: new Date().toISOString() }
      ;(tables['companies'] ??= []).push(company)
      return answer({ company })
    }
    if (name === 'rpc' && url.pathname.endsWith('/record_payment')) {
      const asked = request.postDataJSON() as { p_payment: Row; p_allocations: Row[] }
      const id = `c0000000-0000-4000-8000-${String((made += 1)).padStart(12, '0')}`
      const allocations = asked.p_allocations.map((one, at) => ({ id: `${id.slice(0, -4)}a${String(at).padStart(3, '0')}`, payment_id: id, ...one }))
      const payment = { id, version: 1, ...asked.p_payment, company_id: COMPANY }
      ;(tables['payments'] ??= []).push({ ...payment, payment_allocations: allocations })
      return answer({ payment, allocations })
    }
    if (name === 'rpc' && url.pathname.endsWith('/remember_item')) {
      const { p_item: item } = request.postDataJSON() as { p_item: Row }
      const items = (tables['items'] ??= [])
      const known = items.find((held) => held['name'] === item['name'])
      if (known !== undefined) return answer(Object.assign(known, item))
      items.push({ id: `c0000000-0000-4000-8000-${String((made += 1)).padStart(12, '0')}`, version: 1, times_used: 1, ...item, company_id: COMPANY })
      return answer(items.at(-1))
    }
    // As it says of one from a migration nobody has run: 0045 is the owner's to run.
    if (name === 'rpc' && url.pathname.endsWith('/move_payment')) return answer({ code: 'PGRST202', details: null, hint: null, message: 'Could not find the function public.move_payment in the schema cache' }, 404)
    if (name === 'rpc') return answer(null)
    absent?.asked.add(name)
    // Word for word what PostgREST says of a migration nobody has applied.
    if (absent?.table === name) return answer({ code: 'PGRST205', details: null, hint: null, message: `Could not find the table 'public.${name}' in the schema cache` }, 404)
    const rows = (tables[name] ??= [])
    const wanted = [...url.searchParams].flatMap(([column, test]) => (test.startsWith('eq.') ? [[column, test.slice(3)] as const] : []))
    const match = (row: Row): boolean => wanted.every(([column, value]) => String(row[column]) === value)
    const one = request.headers()['accept']?.includes('vnd.pgrst.object') === true
    const reply = (found: readonly Row[], status = 200) => (one ? (found[0] === undefined ? answer({ code: 'PGRST116', message: 'no rows', details: 'The result contains 0 rows' }, 406) : answer(found[0], status)) : answer(found, status))
    if (method === 'GET') return reply(rows.filter(match))
    if (method === 'DELETE') {
      const gone = rows.filter(match)
      tables[name] = rows.filter((row) => !gone.includes(row))
      return reply(gone)
    }
    const body = request.postDataJSON() as Row | Row[]
    if (method === 'PATCH') {
      const changed = rows.filter(match)
      for (const row of changed) Object.assign(row, body, { version: Number(row['version'] ?? 1) + 1 })
      return reply(changed)
    }
    const added = (Array.isArray(body) ? body : [body]).map((row) => {
      made += 1
      const same = rows.find((held) => row['id'] !== undefined && held['id'] === row['id'])
      if (same !== undefined) return Object.assign(same, row)
      const next = { id: `c0000000-0000-4000-8000-${String(made).padStart(12, '0')}`, version: 1, created_at: new Date().toISOString(), at: new Date().toISOString(), ...row }
      rows.push(next)
      return next
    })
    return reply(added, 201)
  })
}

/** The app's own Worker, which the plain file server these suites use has not got. */
export async function workerAnswers(context: BrowserContext, path: string, run: (body: unknown, method: string) => unknown): Promise<void> {
  await context.route(`**${path}`, (route) => {
    const request = route.request()
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(run(request.method() === 'POST' ? request.postDataJSON() : undefined, request.method())) })
  })
}

/** A file dropped on the page from outside the browser. */
export async function dropFile(page: Page, name: string, type: string, bytes: Buffer): Promise<void> {
  await page.evaluate(
    ([title, kind, held]) => {
      const file = new File([Uint8Array.from(atob(held), (each) => each.charCodeAt(0))], title, { type: kind })
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(file)
      document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
    },
    [name, type, bytes.toString('base64')] as const,
  )
}
