/**
 * The BUILT site, served the way the host serves it: every unknown path is the
 * app, and the `_headers` file's policy is really sent — so a worker or an
 * engine the policy would refuse in production is refused here first.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

/** `SITE` measures another build: the one before a change, say. */
const BUILT = process.env.SITE ?? join(process.cwd(), 'dist')

/** Packed as the host packs it, or a first load is timed at three times its size. */
const packed = new Map<string, Buffer>()
function small(file: string): Buffer {
  const held = packed.get(file) ?? brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
  packed.set(file, held)
  return held
}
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
const headers = (site: string): Record<string, string> => {
  const found: Record<string, string> = {}
  for (const line of readFileSync(join(site, '_headers'), 'utf8').split('\n')) {
    const [, name, value] = /^\s+([\w-]+):\s*(.+)$/.exec(line) ?? []
    // No TLS here, so nothing may insist on it.
    if (name !== undefined && value !== undefined && name.toLowerCase() !== 'strict-transport-security') {
      found[name] ??= value.replace(/;?\s*upgrade-insecure-requests/, '')
    }
  }
  return found
}

/** A phone's line: what the whole visit shares, workers and all. */
export interface Line {
  readonly mbps: number
  /** There and back, in milliseconds. */
  readonly latency: number
}

/** The body in packets, each waiting its turn behind every other file's. */
function over(line: Line): (response: ServerResponse, body: Buffer) => Promise<void> {
  const PACKET = 4_096
  let free = 0
  return async (response, body) => {
    await new Promise((done) => setTimeout(done, line.latency))
    for (let at = 0; at < body.length && !response.destroyed; at += PACKET) {
      const part = body.subarray(at, at + PACKET)
      free = Math.max(free, performance.now()) + (part.length * 8) / (line.mbps * 1_000)
      const wait = free - performance.now()
      // A timer is a millisecond at best: only waits worth one are waited.
      if (wait > 4) await new Promise((done) => setTimeout(done, wait))
      response.write(part)
    }
    response.end()
  }
}

export async function serveSite({ pack = false, line, site = BUILT }: { pack?: boolean; line?: Line; site?: string } = {}): Promise<{ origin: string; stop: () => Promise<void>; served: ReadonlyMap<string, number> }> {
  const sent = headers(site)
  /** Every byte that went out, whoever asked: a page cannot see what its workers fetch. */
  const served = new Map<string, number>()
  const count = (path: string, size: number): void => void served.set(path, (served.get(path) ?? 0) + size)
  const send = line === undefined ? undefined : over(line)
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname)
    const asset = join(site, path)
    const file =
      path !== '/' && asset.startsWith(site) && existsSync(asset) && statSync(asset).isFile()
        ? asset
        : join(site, 'index.html')
    // As Cloudflare does it: kept, and asked about each time by its fingerprint.
    const etag = `"${statSync(file).size}-${Math.round(statSync(file).mtimeMs)}"`
    const type = { ...sent, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', etag, 'cache-control': 'public, max-age=0, must-revalidate' }
    if (request.headers['if-none-match'] === etag) {
      response.writeHead(304, type)
      return void response.end()
    }
    if (pack && /\.(html|js|mjs|css|wasm|json|svg|webmanifest)$/.test(file)) {
      count(path, small(file).length)
      response.writeHead(200, { ...type, 'content-encoding': 'br' })
      return void (send?.(response, small(file)) ?? response.end(small(file)))
    }
    count(path, statSync(file).size)
    response.writeHead(200, type)
    if (send !== undefined) return void send(response, readFileSync(file))
    createReadStream(file).pipe(response)
  })
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    origin: `http://localhost:${port}`,
    served,
    stop: () =>
      new Promise((done) => {
        server.closeAllConnections()
        server.close(() => done())
      }),
  }
}
