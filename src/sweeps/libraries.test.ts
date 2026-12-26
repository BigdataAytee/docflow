/**
 * Somebody else's code is the part of this app that will be abandoned, sold or
 * broken first. So each library is spoken to from one place, that place is
 * written here, and every version is exact: the build of ten years from now
 * fetches what this one did (`REBUILD.md`).
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/** Library → the only files, or folder, that may name it. */
const HOMES: Readonly<Record<string, readonly string[]>> = {
  '@supabase/supabase-js': ['src/data/supabase/'],
  '@sqlite.org/sqlite-wasm': ['src/data/sqlite/store.worker.ts'],
  'tesseract.js': ['src/features/capture/ocr.ts', 'src/web/engines.ts', 'src/web/engines.demo.ts'],
  'pdfjs-dist': ['src/features/requests/files/pdf.ts'],
  '@huggingface/transformers': ['src/features/capture/hear.worker.ts'],
  'zxing-wasm': ['src/web/barcode.ts'],
  'wasm-feature-detect': ['src/web/offline.ts'],
}
/** What the screens are written in. Changing one of these is rewriting them. */
const WRITTEN_IN = ['react', 'react-dom', 'react-router-dom']
/** Served as files beside the app and never imported by it. */
const SERVED = ['libheif-js']

/** `@a/b/c` → `@a/b`. */
const nameOf = (from: string): string => from.split('/').slice(0, from.startsWith('@') ? 2 : 1).join('/')

/** Asked of the compiler: a pattern reads ordinary sentences as imports. */
export const librariesIn = (source: string): readonly string[] =>
  ts.preProcessFile(source).importedFiles.map(({ fileName }) => fileName).filter((from) => !/^[./]|^node:/.test(from)).map(nameOf)

const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8')
const filesUnder = (dir: string): string[] =>
  readdirSync(join(process.cwd(), dir), { recursive: true, encoding: 'utf8' }).map((name) => `${dir}/${name}`)
const shipped = filesUnder('src').filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$|harness\.tsx?$|pressAction\.ts$/.test(path))
const manifest = JSON.parse(read('package.json')) as Record<'dependencies' | 'devDependencies', Record<string, string>>

describe('Every library has one home', () => {
  it('is named nowhere else', () => {
    const strays = shipped.flatMap((path) =>
      librariesIn(read(path))
        .filter((name) => !WRITTEN_IN.includes(name) && !(HOMES[name] ?? []).some((home) => path.startsWith(home)))
        .map((name) => `${path} → ${name}`),
    )
    expect(strays).toEqual([])
  })

  it('and none is installed that nothing uses', () => {
    const used = new Set(shipped.flatMap((path) => librariesIn(read(path))))
    expect(Object.keys(manifest.dependencies).filter((name) => !used.has(name) && !SERVED.includes(name))).toEqual([])
    expect(Object.keys(HOMES).filter((name) => !used.has(name))).toEqual([])
  })

  it('and REBUILD.md says what each is for', () => {
    const book = read('REBUILD.md')
    expect(Object.keys(manifest.dependencies).filter((name) => !book.includes(`\`${name}\``))).toEqual([])
  })
})

describe('Every version is exact', () => {
  it('in the app', () => {
    const loose = Object.entries({ ...manifest.dependencies, ...manifest.devDependencies }).filter(([, version]) => !/^\d+\.\d+\.\d+(-[\w.-]+)?$/.test(version))
    expect(loose).toEqual([])
  })

  it('and on the server', () => {
    const asked = filesUnder('supabase/functions')
      .filter((path) => path.endsWith('.ts'))
      .flatMap((path) => [...read(path).matchAll(/from '((?:https:|npm:|jsr:)[^']+)'/g)].map(([, from]) => from!))
    expect(asked.length).toBeGreaterThan(0)
    expect(asked.filter((from) => !/@\d+\.\d+\.\d+$/.test(from))).toEqual([])
  })
})
