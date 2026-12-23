/**
 * Sending words: to WhatsApp when there is a number, and to anything else.
 *
 * Nothing goes by itself (§L1). WhatsApp opens with the message written and
 * waits for the person to press send.
 */

import { useState } from 'react'

import { useCompany } from '../app/context'
import type { ShareResult, SharePort } from './port'
import type { ShareText } from './text'

export interface SendTextProps {
  readonly port: SharePort
  readonly text: ShareText
  /** Digits, country code first. Empty when there is no number. */
  readonly whatsApp: string
}

export function SendText({ port, text, whatsApp }: SendTextProps) {
  const { strings } = useCompany()
  const [result, setResult] = useState<ShareResult | null>(null)
  const can = port.capability()

  return (
    <div className="mt-3 flex flex-col gap-2">
      {whatsApp !== '' && (
        <a
          href={`https://wa.me/${whatsApp}?text=${encodeURIComponent(text.body)}`}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-tap items-center justify-center rounded-full bg-brand px-4 text-sm font-semibold text-white"
        >
          {strings.chase.sendOnWhatsApp}
        </a>
      )}
      {(can.sheet || can.clipboard) && (
        <button
          type="button"
          className="min-h-tap w-full rounded-full border border-edge/10 bg-surface px-4 text-sm font-semibold"
          onClick={() => void port.share({ title: text.title, text: text.body }).then(setResult)}
        >
          {can.sheet ? strings.share.sendText : strings.share.copyInstead}
        </button>
      )}
      {result !== null && (
        <p className="text-xs opacity-70" role="status">
          {result.outcome === 'handed_off'
            ? result.channel === 'clipboard'
              ? strings.share.copied
              : strings.share.handedOff
            : result.outcome === 'dismissed'
              ? strings.share.dismissed
              : strings.share.failed}
        </p>
      )}
    </div>
  )
}
