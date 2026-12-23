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
import { dropFile, fileShown } from './live'

export function usePictures(): ImageOf {
  const { repositories } = useCompany()
  const [held, setHeld] = useState<ReadonlyMap<string, string | undefined>>(new Map())
  const asked = useRef(new Set<string>())

  return useCallback<ImageOf>(
    (page) => {
      // The stored copy as soon as there is one: it is what will be here tomorrow.
      const dropped = fileShown(page.id)
      const { assetId } = page
      if (assetId === undefined) return dropped
      if (held.has(assetId)) return held.get(assetId) ?? dropped
      // Asked for once, whoever draws it and however often.
      if (!asked.current.has(assetId)) {
        asked.current.add(assetId)
        void repositories.assets
          .get(assetId)
          .catch(() => null)
          .then((asset) => {
            setHeld((now) => new Map(now).set(assetId, asset?.dataUrl))
            if (asset !== null) dropFile(page.id)
          })
      }
      return dropped ?? null
    },
    [held, repositories],
  )
}
