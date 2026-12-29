/** Which order answers which request, for the screens that say so. */
import { useMemo } from 'react'

import { orderLinks, type OrderLinks } from '../domain/requests/orderMatch'
import { useAppData } from './store'

export function useOrderLinks(): OrderLinks {
  const { orders, requests, documents } = useAppData()
  return useMemo(() => orderLinks(orders, requests, documents), [orders, requests, documents])
}
