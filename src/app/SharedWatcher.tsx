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

import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useIntake } from './intake/Intake'
import { ORDERS, REQUESTS, onOrders, requestPath } from './paths'
import { onShared, pollShared, takeShared } from '../web/share-target'

export function SharedWatcher() {
  const navigate = useNavigate()
  const inbox = useIntake()
  const place = useLocation()
  const at = useRef(place)
  at.current = place
  const intake = useRef(inbox)
  intake.current = inbox

  useEffect(() => {
    let live = true

    const look = (): void => {
      // Finds nothing most times, and then nothing moves: a poll that
      // navigated would yank a person off the screen they were using every
      // time they switched apps. What it finds goes through `onShared`.
      void pollShared()
    }

    const onVisible = (): void => {
      if (document.visibilityState === 'visible') look()
    }
    document.addEventListener('visibilitychange', onVisible)

    /*
     * ONE goes straight to what it made; several land on the list, where every
     * one of them can be seen being read. Refused, the list says why.
     */
    const take = (): void => {
      const files = takeShared()
      if (files.length === 0) return
      // Dropped where the purchase orders are, it is one. Anywhere else it says so itself.
      const order = onOrders(at.current)
      void intake.current.take(files, undefined, order ? 'order' : undefined).then((made) => {
        if (!live) return
        const [only] = made
        navigate(made.length === 1 && files.length === 1 && only !== undefined ? requestPath(only.id) : order ? ORDERS : REQUESTS)
      })
    }
    const stop = onShared(take)
    // And whatever was handed over before there was anybody to hear of it.
    take()

    look()
    return () => {
      live = false
      stop()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [navigate])

  return null
}
