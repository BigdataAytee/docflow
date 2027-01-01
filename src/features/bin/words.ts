/** What something in the Bin, or a line of the activity, is called. */
import type { ActivityEntry, BinEntry } from '../../data/repositories'
import { methodName } from '../payments/methods'
import { format, type UiStrings } from '../../domain/locale/data/strings'
import { type LocaleProfile, labelInSentence as typeInSentence } from '../../domain/locale/profile'
import { DOCUMENT_TYPES, type DocumentType } from '../../domain/documents/types'

type Called = Pick<BinEntry | ActivityEntry, 'kind' | 'name'> & { readonly sort?: string; readonly action?: ActivityEntry['action'] }

const isType = (sort: string | undefined): sort is DocumentType => (DOCUMENT_TYPES as readonly string[]).includes(sort ?? '')

/** "Draft invoice Okoro", "Customer Musa", "Waybill WAY-0003". */
export function whatItWas(strings: UiStrings, profile: LocaleProfile, { kind, sort, name, action }: Called): string {
  const k = strings.bin.kinds
  const called = kind === 'payment_link' ? methodName(strings, name) : name
  const noun = (): string => {
    switch (kind) {
      case 'documents': {
        const label = typeInSentence(profile, isType(sort) ? sort : 'invoice')
        return action === 'cancelled' ? label.charAt(0).toLocaleUpperCase() + label.slice(1) : format(strings.bin.draft, { label })
      }
      case 'requests':
        return sort === 'order' ? k.order : k.request
      case 'bin':
      case 'users':
        return ''
      default:
        return k[kind]
    }
  }
  return [noun(), called].filter((part) => part !== '').join(' ')
}

/** One line of the record, as a person would say it. */
export function whatWasDone(strings: UiStrings, profile: LocaleProfile, entry: ActivityEntry): string {
  const a = strings.activity
  if (entry.action === 'emptied') return format(a.emptied, { count: entry.name })
  if (entry.action === 'role') return format(entry.sort === 'owner' ? a.madeOwner : a.madeStaff, { name: entry.name })
  return format(a.did[entry.action], { what: whatItWas(strings, profile, entry) })
}
