/**
 * `runExport` — the decision layer between the archive and the file.
 *
 * This file exists because two mutations survived without it: handing over an
 * incomplete archive, and reporting a dismissed share as a success. Both are
 * lies told to somebody deciding whether their records are safe, and neither
 * was visible from the archive tests or the panel tests — the seam between
 * them had nothing testing it at all.
 */

import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { createMemoryRepositories, emptyState } from '../../data/repositories'
import type { MemoryState } from '../../data/repositories'
import type { Repositories } from '../../data/repositories/types'
import type { SharedFile } from '../../share/port'
import type { SaveFile } from '../../share/save'
import { runExport } from './action'

const COMPANY = 'co_1'

const state = (): MemoryState => ({
  ...emptyState(),
  companies: [
    {
      id: COMPANY,
      name: 'Dynamic Renaissance Ltd',
      localeRegion: 'NG',
      localeLanguage: 'en',
        currency: 'NGN',
      numberingPrefixes: {},
      bankFields: {},
      enabledPaymentMethods: [],
      nameStyle: 'classic',
      logoSize: 'M',
    },
  ],
})

/** A device that takes files, and what it was given. */
function disk(takes = true) {
  const files: SharedFile[] = []
  const save: SaveFile = (file) => {
    if (takes) files.push(file)
    return takes
  }
  return { save, files }
}

const broken = (): Repositories => ({
  ...createMemoryRepositories(state()),
  payments: {
    ...createMemoryRepositories(state()).payments,
    listForCompany: async () => {
      throw new Error('the disk is full')
    },
  },
})

const at = () => new Date('2026-09-13T10:00:00.000Z')
const run = (save: SaveFile, repositories = createMemoryRepositories(state())) =>
  runExport(repositories, COMPANY, save, at)

describe('An incomplete archive is never handed over', () => {
  it('saves nothing, and says why', async () => {
    const { save, files } = disk()
    expect((await run(save, broken())).kind).toBe('incomplete')
    // The owner believes a file whole: there is no second chance for a caveat.
    expect(files).toEqual([])
  })
})

describe('What actually happened is what gets reported', () => {
  it('says it plainly when the device cannot save files (§N)', async () => {
    expect((await run(disk(false).save)).kind).toBe('unavailable')
  })

  it('reports a refusal with its reason, never as saved', async () => {
    const refuse: SaveFile = () => {
      throw new Error('no space')
    }
    expect(await run(refuse)).toMatchObject({ kind: 'failed', reason: 'no space' })
  })
})

describe('What goes out', () => {
  it('is one named file holding every kind of record', async () => {
    const { save, files } = disk()
    expect(await run(save)).toMatchObject({ kind: 'saved', filename: 'docflow-backup-2026-09-13.json' })
    expect(files.map((file) => file.name)).toEqual(['docflow-backup-2026-09-13.json'])
    const archive = JSON.parse(new TextDecoder().decode(files[0]!.bytes)) as Record<string, unknown>
    expect(Object.keys(archive).sort()).toEqual(
      ['assets', 'company', 'credits', 'customers', 'documents', 'expenses', 'items', 'meta', 'payments', 'recurrences', 'requests', 'shares'],
    )
  })

  /**
   * THE BACKUP LEFT EVERY ENQUIRY OUT, from the day enquiries were added.
   * Whatever the app can list for a company is either in the file or named
   * here with the reason it is not.
   */
  it('leaves out no kind of record without saying so', () => {
    // `bin`: what somebody deleted. A copy of everything is not a way round that.
    const NOT_RECORDS = ['account', 'bin', 'publicLinks', 'documents', 'payments', 'credits']
    const listed = Object.entries(createMemoryRepositories(state()))
      .filter(([, repository]) => typeof repository === 'object' && 'list' in (repository as object))
      .map(([name]) => name)
      .filter((name) => !NOT_RECORDS.includes(name))
    const source = readFileSync('src/features/export/archive.ts', 'utf8')
    for (const name of listed) expect(source, name).toContain(`repositories.${name}.list(`)
  })
})
