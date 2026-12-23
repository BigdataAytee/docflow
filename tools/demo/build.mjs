/**
 * Folds the demo build into one file (§T).
 *
 * Vite cannot emit a single HTML file on its own, so this reads what it
 * emitted and writes the page with the stylesheet and the script inside it.
 * `</script` inside the bundle would close the tag early, so it is escaped —
 * it only ever occurs inside a string, where the backslash is legal.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const dir = resolve(process.cwd(), 'dist-demo')
const css = readFileSync(resolve(dir, 'app.css'), 'utf8')
const js = readFileSync(resolve(dir, 'app.js'), 'utf8').replace(/<\/script/gi, String.raw`<\/script`)
  // Inside a script this one opens a comment nothing ever closes.
  .replace(/<!--/g, String.raw`\x3c!--`)

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>DocFlow — demo</title>
    <style>${css}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>${js}</script>
  </body>
</html>
`

const out = resolve(process.cwd(), 'docflow-demo.html')
writeFileSync(out, page)
console.log(`${out} — ${Math.round(page.length / 1024)} KB, opens by double-clicking it`)
