/**
 * WATCHING FOR A SHARED SCREENSHOT (the enquiry inbox).
 *
 * Mounted once inside the router, so wherever somebody is standing when they
 * share a picture into DocFlow, the app goes to the inbox and the picture
 * becomes a request. Rendered nothing: it is a listener, not a screen.
 *
 * TWO MOMENTS, because Android has two. A share can start the app cold — the
 * mount covers that — or arrive while it is already running and backgrounded,
 * which surfaces as the page becoming visible again. Polling on visibility
 * rather than on a plugin event keeps this working in a plain WebView with no
 * extra listener to leak.
 */

import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

import { REQUESTS } from './paths'
import { onShared, pollShared, sharedCount } from '../native/share-target'

export function SharedWatcher() {
  const navigate = useNavigate()

  useEffect(() => {
    let live = true

    const look = (): void => {
      void pollShared().then((count) => {
        // Only move somebody when something actually arrived. A poll that
        // finds nothing must never navigate — that would yank a person off
        // the screen they were using every time they switched apps.
        if (live && count > 0) navigate(REQUESTS)
      })
    }

    look()
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') look()
    }
    document.addEventListener('visibilitychange', onVisible)

    /*
     * And go to the inbox when a picture is waiting but nothing is taking it.
     *
     * The inbox takes one share at a time, and it only listens while its own
     * list is on screen. Share two screenshots at once, or share one while
     * standing on a request, and the rest would sit in the queue with nobody
     * subscribed — this is what goes back for them.
     */
    const stop = onShared(() => {
      if (live && sharedCount() > 0) navigate(REQUESTS)
    })

    return () => {
      live = false
      stop()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [navigate])

  return null
}
