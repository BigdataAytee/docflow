/**
 * An account, with nobody's server behind it: the app built for a project,
 * and a stand-in that keeps rows the way PostgREST does, in memory.
 */
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import type { BrowserContext, Page } from 'playwright'

export const PROJECT = 'https://records.example'
export const COMPANY = 'c0000000-0000-4000-8000-000000000001'
const USER = 'c0000000-0000-4000-8000-0000000000a1'

type Row = Record<string, unknown>
export type Tables = Record<string, Row[]>

/** Its own folder, beside the ordinary build that the other suites open. */
export function buildForAccount(): string {
  const out = join(process.cwd(), 'node_modules', '.cache', 'site-account')
  execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], {
    // The test runner's own NODE_ENV would make this a build nobody is given.
    env: { ...process.env, NODE_ENV: 'production', VITE_SUPABASE_URL: PROJECT, VITE_SUPABASE_ANON_KEY: 'anon' },
    stdio: 'pipe',
  })
  return out
}

const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }

/** Signed in before the first page opens, and every request answered here. */
export async function signedIn(
  context: BrowserContext,
  tables: Tables,
  functions: Readonly<Record<string, (body: unknown, method: string) => unknown>>,
): Promise<void> {
  const expires = Math.floor(Date.now() / 1000) + 86_400
  const user = { id: USER, aud: 'authenticated', role: 'authenticated', email: 'owner@example.com', app_metadata: { company_id: COMPANY }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const token = `${part({ alg: 'none' })}.${part({ sub: USER, role: 'authenticated', exp: expires, app_metadata: { company_id: COMPANY } })}.x`
  const session = { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 86_400, expires_at: expires, user }
  await context.addInitScript((held) => localStorage.setItem('docflow.auth', held), JSON.stringify(session))

  let made = 0
  await context.route(`${PROJECT}/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const answer = (body: unknown, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const [, area, , name = ''] = url.pathname.split('/')
    if (area === 'auth') return answer(url.pathname.endsWith('/user') ? user : session)
    if (area === 'functions') {
      const run = functions[url.pathname.split('/')[3] ?? '']
      return run === undefined ? answer({}, 404) : answer(run(method === 'POST' ? request.postDataJSON() : undefined, method))
    }
    if (name === 'rpc') return answer(null)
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
