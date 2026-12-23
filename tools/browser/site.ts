/**
 * The BUILT site, served the way the host serves it: every unknown path is the
 * app, and the `_headers` file's policy is really sent — so a worker or an
 * engine the policy would refuse in production is refused here first.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

const DIST = join(process.cwd(), 'dist')
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

/** The block for every path, as `Name: value` pairs. */
const headers = (): Record<string, string> => {
  const found: Record<string, string> = {}
  for (const line of readFileSync(join(DIST, '_headers'), 'utf8').split('\n')) {
    const [, name, value] = /^\s+([\w-]+):\s*(.+)$/.exec(line) ?? []
    // No TLS here, so nothing may insist on it.
    if (name !== undefined && value !== undefined && name.toLowerCase() !== 'strict-transport-security') {
      found[name] ??= value.replace(/;?\s*upgrade-insecure-requests/, '')
    }
  }
  return found
}

export async function serveSite(): Promise<{ origin: string; stop: () => Promise<void> }> {
  const sent = headers()
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname)
    const asset = join(DIST, path)
    const file =
      path !== '/' && asset.startsWith(DIST) && existsSync(asset) && statSync(asset).isFile()
        ? asset
        : join(DIST, 'index.html')
    response.writeHead(200, { ...sent, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
    createReadStream(file).pipe(response)
  })
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    origin: `http://localhost:${port}`,
    stop: () =>
      new Promise((done) => {
        server.closeAllConnections()
        server.close(() => done())
      }),
  }
}
