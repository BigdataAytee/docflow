/** "Delete this?", for what goes to the Bin and can be had back from it. */
import { useCompany } from '../app/context'
import { useWhy } from '../app/hasBin'
import { format } from '../domain/locale/data/strings'
import { ConfirmSheet } from './ConfirmSheet'

export function DeleteSheet({ name, action, onConfirm, onCancel }: { readonly name: string; readonly action: string; readonly onConfirm: () => void; readonly onCancel: () => void }) {
  const { strings } = useCompany()
  return <ConfirmSheet title={format(strings.bin.ask, { name })} why={useWhy(strings.bin.askWhy)} action={action} onConfirm={onConfirm} onCancel={onCancel} />
}
