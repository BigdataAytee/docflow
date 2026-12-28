/** The picture reader, over the Worker the app is served by. */
import type { SupabaseClient } from '@supabase/supabase-js'

import { NotReadOnline, type PictureReader, type ReaderStanding } from '../pictureReader'
import { askWorker } from './worker'

interface Said {
  readonly read: {
    readonly buyer?: string
    readonly reference?: string
    readonly deadline?: string
    readonly delivery_location?: string
    readonly lines: readonly { readonly item_number?: string; readonly description: string; readonly name?: string; readonly quantity?: number; readonly unit?: string }[]
  }
  readonly spent: number
  readonly limit: number
}

export function createPictureReader(client: SupabaseClient): PictureReader {
  const ask = <T,>(body?: object, signal?: AbortSignal): Promise<T> =>
    askWorker<T>(client, '/api/read', (reason) => new NotReadOnline(reason), body, signal)
  return {
    async read(picture, signal) {
      const { read, spent, limit } = await ask<Said>({ picture }, signal)
      const { delivery_location, lines, ...rest } = read
      return {
        ...rest,
        ...(delivery_location === undefined ? {} : { deliveryLocation: delivery_location }),
        lines: lines.map(({ item_number, ...line }) => ({ ...line, ...(item_number === undefined ? {} : { itemNumber: item_number }) })),
        spent,
        limit,
      }
    },
    standing: () => ask<ReaderStanding>(),
    turn: (on) => ask<ReaderStanding>({ on }),
  }
}
