/** A photographed order, from what the Worker makes of the model's answer to what goes on the bill. */
import { expect, it, vi } from 'vitest'

import { readFrom } from '../../../worker/read'
import { addressOn } from '../../domain/requests/orderAddress'
import { pricedOn } from '../../domain/requests/orderMoney'
import { moneyFrom } from '../../features/requests/details'
import { createPictureReader } from './pictureReader'

it('a picture of an order has its prices, its sums and the address, as the parts that make a bill read them', async () => {
  const page = { buyer: 'Kano Feeds Ltd', lines: [{ item_number: '77A10-20301', description: 'CONTROL VALVE', quantity: 1, unit: 'PC', unit_price: '3,000,000.00', amount: '3,000,000.00' }], address: '4 Mill Road, Kano', sums: ['VAT 7.5% 225,000.00', null, 'Withholding tax 2% 60,000.00', 'Total 3,165,000.00'] }
  const read = readFrom(JSON.stringify(page))
  const reader = createPictureReader({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } } as never)
  vi.stubGlobal('fetch', async () => Response.json({ ok: true, read, spent: 0, limit: 1 }))
  const words = moneyFrom(await reader.read('data:image/jpeg;base64,/9j/4AAQ', new AbortController().signal))
  vi.unstubAllGlobals()
  expect(pricedOn(words, 'NGN')?.terms).toMatchObject({ taxRatePpm: 75_000, whtRatePpm: 20_000, totalMinor: 316_500_000 })
  expect(addressOn(words, 'Kano Feeds Ltd', 'Sola Ventures')).toBe('4 Mill Road, Kano')
})
