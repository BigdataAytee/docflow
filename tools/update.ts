/**
 * The way out for a browser holding on to an old copy of the app: a page at
 * UPDATE that lets go of the kept copy of the APP and opens it afresh. The
 * records, the sign-in and pictures shared but not yet taken in are not
 * touched.
 *
 * WHERE IT IS MATTERS. Every version answers any other address from its own
 * kept copy, /api/ included for the older ones. An engine's folder is the one
 * place they have all gone to the server for, and never kept a page from.
 */
import type { Plugin } from 'vite'

import { READ_PATH } from '../src/web/engine-paths'

/** The host serves `update.html` at this too. */
export const UPDATE = `${READ_PATH}update`

const PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Updating DocFlow</title>
<body style="font:18px/1.5 system-ui;margin:0;padding:48px 24px;color:#1b2559;background:#eef1fc">
<p id="said" role="status">Updating DocFlow…</p>
<p><a href="/">Open DocFlow</a></p>
<script>
(async () => {
  try {
    const kept = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : []
    for (const each of kept) await each.unregister()
    for (const name of await caches.keys()) if (name.startsWith('docflow-app-')) await caches.delete(name)
    location.replace('/')
  } catch {
    document.getElementById('said').textContent = 'It could not be updated here. Close every DocFlow tab, then open it again.'
  }
})()
</script>
</body>
</html>`

export const updatePage = (): Plugin => ({
  name: 'docflow-update-page',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: `${UPDATE.slice(1)}.html`, source: PAGE })
  },
})
