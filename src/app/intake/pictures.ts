/**
 * The pictures of enquiries, fetched when one is looked at.
 *
 * Every full-size screenshot used to be read when the app opened and again
 * after every save. Now the list draws the small copy it already has, and the
 * large one is asked for by the screen that shows it and let go with it.
 */

import { useCallback, useRef, useState } from 'react'

import type { ImageOf } from '../../features/requests/preview'
import { useCompany } from '../context'
import { fileShown } from './live'

export function usePictures(): ImageOf {
  const { repositories } = useCompany()
  const [held, setHeld] = useState<ReadonlyMap<string, string | undefined>>(new Map())
  const asked = useRef(new Set<string>())

  return useCallback<ImageOf>(
    (page) => {
      const dropped = fileShown(page.id)
      if (dropped !== undefined) return dropped
      const { assetId } = page
      if (assetId === undefined) return undefined
      if (held.has(assetId)) return held.get(assetId)
      // Asked for once, whoever draws it and however often.
      if (!asked.current.has(assetId)) {
        asked.current.add(assetId)
        void repositories.assets
          .get(assetId)
          .catch(() => null)
          .then((asset) => setHeld((now) => new Map(now).set(assetId, asset?.dataUrl)))
      }
      return null
    },
    [held, repositories],
  )
}
