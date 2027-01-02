/**
 * "Delete this customer?", from the list and from their own page. One with
 * documents is archived instead, and the sheet says so. It stays open on a
 * failure, which is said where they are looking, and can be tried again.
 */
import { useState } from 'react'

import { useCompany } from '../../app/context'
import { useWhy } from '../../app/hasBin'
import type { Customer } from '../../data/repositories'
import { format } from '../../domain/locale/data/strings'
import { ConfirmSheet } from '../../ui'

export interface RemoveCustomerProps {
  readonly customer: Customer
  /** Anything made for them, or nobody knows. */
  readonly hasPapers: boolean
  /** Staff may be refused, and are told it is that. */
  readonly isOwner: boolean
  readonly onRemove: () => Promise<void>
  readonly onArchive: () => Promise<void>
  /** Done, or left. */
  readonly onClose: () => void
}

export function RemoveCustomer({ customer, hasPapers, isOwner, onRemove, onArchive, onClose }: RemoveCustomerProps) {
  const { strings } = useCompany()
  const words = strings.customers
  const why = useWhy(words.removeWhy)
  const [state, setState] = useState<'asking' | 'busy' | 'failed'>('asking')
  const problem = hasPapers ? words.archiveFailed : isOwner ? words.removeFailed : strings.bin.ownersOnly
  return (
    <ConfirmSheet
      title={format(hasPapers ? words.archiveAsk : words.removeAsk, { name: customer.name })}
      why={hasPapers ? words.archiveWhy : why}
      action={hasPapers ? words.archive : words.remove}
      {...(state === 'failed' ? { problem } : {})}
      onConfirm={() => {
        if (state === 'busy') return
        setState('busy')
        ;(hasPapers ? onArchive : onRemove)().then(onClose, (cause: unknown) => {
          console.warn('Could not take the customer out:', cause)
          setState('failed')
        })
      }}
      onCancel={onClose}
    />
  )
}
