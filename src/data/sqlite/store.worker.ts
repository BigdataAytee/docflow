/**
 * The database file, in the browser's own private storage (OPFS).
 *
 * A worker because the file handles that make a write DURABLE before it
 * returns exist nowhere else. It does nothing but answer statements; what they
 * mean is the repositories' business.
 *
 * ONE TAB HOLDS THE FILE. SQLite's pool takes exclusive handles, so a second
 * tab cannot open it, and two tabs writing one ledger is not something to be
 * clever about. The Web Lock is asked first because it answers cleanly where
 * the handles would only throw, and the browser lets go of it however the tab
 * ends.
 */

import sqlite3InitModule from '@sqlite.org/sqlite-wasm'

import { type WasmDatabase, answer } from './engine'
import type { SqlValue } from './driver'

export type Opened = 'open' | 'busy' | 'unsupported'

export type Request =
  | { readonly id: number; readonly op: 'open'; readonly waitMs: number }
  | { readonly id: number; readonly op: 'ask'; readonly sql: string; readonly params: readonly SqlValue[] }
  | { readonly id: number; readonly op: 'close' }

const LOCK = 'docflow-records'
const FILE = '/docflow.sqlite3'

let db: WasmDatabase | null = null
let letGo: (() => void) | null = null
let pauseFiles: (() => void) | null = null

/** Resolves once the lock is held; false if somebody else kept it. */
function hold(waitMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    navigator.locks
      .request(LOCK, { signal: AbortSignal.timeout(waitMs) }, () => {
        resolve(true)
        return new Promise<void>((release) => {
          letGo = release
        })
      })
      .catch(() => resolve(false))
  })
}

async function open(waitMs: number): Promise<Opened> {
  if (
    typeof navigator.storage?.getDirectory !== 'function' ||
    typeof FileSystemFileHandle === 'undefined' ||
    !('createSyncAccessHandle' in FileSystemFileHandle.prototype) ||
    navigator.locks === undefined
  ) {
    return 'unsupported'
  }
  // A private window can have the API and refuse to use it.
  try {
    await navigator.storage.getDirectory()
  } catch {
    return 'unsupported'
  }
  if (!(await hold(waitMs))) return 'busy'

  const sqlite3 = await sqlite3InitModule()
  // The last page's handles can outlive it by a moment on a quick reload.
  for (let attempt = 0; ; attempt += 1) {
    try {
      const pool = await sqlite3.installOpfsSAHPoolVfs({
        // A failed name stays failed for the life of the worker; the folder,
        // which is what holds the file, never changes.
        name: `docflow-${attempt}`,
        directory: '/docflow',
      })
      db = new pool.OpfsSAHPoolDb(FILE) as unknown as WasmDatabase
      pauseFiles = () => pool.pauseVfs()
      return 'open'
    } catch (cause) {
      if (attempt === 5) {
        letGo?.()
        throw cause
      }
      await new Promise((again) => setTimeout(again, 150))
    }
  }
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.op === 'open') {
      self.postMessage({ id: data.id, value: await open(data.waitMs) })
    } else if (data.op === 'ask') {
      if (db === null) throw new Error('The database is closed.')
      self.postMessage({ id: data.id, value: answer(db, data.sql, data.params) })
    } else {
      db?.close()
      db = null
      pauseFiles?.()
      letGo?.()
      self.postMessage({ id: data.id, value: null })
    }
  } catch (cause) {
    self.postMessage({ id: data.id, error: cause instanceof Error ? cause.message : String(cause) })
  }
}
