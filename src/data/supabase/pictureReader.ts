/** The picture reader, over the Worker the app is served by. */
import type { SupabaseClient } from '@supabase/supabase-js'

import type { Contact } from '../../features/contacts/contact'
import { NotReadOnline, type PictureReader, type ReaderStanding } from '../pictureReader'
import { askWorker } from './worker'

interface Said {
  readonly read: {
    readonly contact?: Contact
    readonly buyer?: string
    readonly reference?: string
    readonly deadline?: string
    readonly delivery_location?: string
    readonly lines: readonly { readonly item_number?: string; readonly description: string; readonly name?: string; readonly quantity?: number; readonly unit?: string; readonly unit_price?: string; readonly amount?: string }[]
    readonly address?: string
    readonly sums?: readonly string[]
  }
}

export function createPictureReader(client: SupabaseClient): PictureReader {
  const ask = <T,>(body?: object, signal?: AbortSignal): Promise<T> =>
    askWorker<T>(client, '/api/read', (reason) => new NotReadOnline(reason), body, signal)
  return {
    async read(picture, signal) {
      const { read } = await ask<Said>({ picture }, signal)
      const { delivery_location, lines, ...rest } = read
      return {
        ...rest,
        ...(delivery_location === undefined ? {} : { deliveryLocation: delivery_location }),
        lines: lines.map(({ item_number, unit_price, ...line }) => ({ ...line, ...(unit_price === undefined ? {} : { unitPrice: unit_price }), ...(item_number === undefined ? {} : { itemNumber: item_number }) })),
      }
    },
    standing: () => ask<ReaderStanding>(),
    turn: (on) => ask<ReaderStanding>({ on }),
  }
}
