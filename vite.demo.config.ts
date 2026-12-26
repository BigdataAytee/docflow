/**
 * THE ONE-FILE DEMO (§T, §G).
 *
 * `npm run demo:file` builds the real app into a single HTML file that opens
 * by double-clicking it — no server, no install, no network. It exists so the
 * app can be SHOWN to somebody who has nothing set up: a browser and a file.
 *
 * Three differences from every other build, and each is forced by file://:
 *
 * - One classic script, not modules. A browser refuses to fetch an ES module
 *   from file:// (opaque origin), so the whole bundle is one IIFE with its
 *   dynamic imports folded in, inlined into the page by `tools/demo/build.mjs`
 *   along with the CSS and the one image.
 * - The in-memory router. `history.pushState` throws on file://, and the path
 *   of a file is not a route — the first attempt rendered "That page is not
 *   here" because the router read `/tmp/.../docflow-demo.html` and looked for
 *   it. `router="memory"` navigates without touching the URL.
 * - The screenshot fixtures as its data, through `createMemoryRepositories`,
 *   so there are records to open. Nothing is written anywhere; closing the tab
 *   is the reset, and the demo banner at the top says exactly that.
 *
 * It is not the app anybody installs and it is not published: `dist/` keeps
 * the bytes it had, and the output file is gitignored.
 */

import { type Plugin, defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

/**
 * The readers are packed inside, because one file has nothing beside it.
 *
 * They used to be switched off here, in silence: a screenshot added to the
 * demo was kept, never read, and never found. `tools/browser/demo.test.ts`
 * now adds one and searches for it. A page shown inside
 * another may not have the microphone, so that alone is left out, and its button
 * with it.
 */
const packed: Plugin = {
  name: 'docflow-demo-engines',
  enforce: 'pre',
  resolveId(source, importer) {
    return /\/engines$/.test(source) && importer !== undefined
      ? resolve(process.cwd(), 'src/web/engines.demo.ts')
      : undefined
  },
  transform: (_code, id) =>
    id.endsWith('/features/capture/ports.ts')
      ? `import { unavailablePorts } from './port'
import { browserReader } from './ocr'
export const capturePorts = () => ({ speech: unavailablePorts('no_engine').speech, text: browserReader })`
      : undefined,
}

export default defineConfig({
  plugins: [react(), packed],
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
    // One stylesheet and one script, with the image as a data URL: anything
    // left as a separate file would be a request file:// cannot make.
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    modulePreload: false,
    rollupOptions: {
      input: resolve(process.cwd(), 'demo.html'),
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'app.js',
        assetFileNames: 'app.[ext]',
      },
    },
  },
})
