/**
 * Names, in the page itself, every script the app is certain to need.
 *
 * A browser finds out about a script when the one that asks for it has
 * arrived, so four in a row are four trips there and back: over half a second
 * on a poor connection, spent downloading nothing. Named here, they come
 * together.
 *
 * The app's look goes behind the first thing on the page, which has its own:
 * in the head, nothing at all is drawn until it has come. And the account's
 * server is greeted at once, so that the first question to it is not three
 * trips there and back.
 */
import type { Plugin, Rollup } from 'vite'

const LOCAL = ['src/data/sqlite/local.ts', 'src/data/sqlite/browser.ts', 'src/data/sqlite/repositories.ts']
const ACCOUNT = ['src/data/supabase/client.ts', 'src/data/supabase/repositories.ts', 'src/data/supabase/session.ts', 'src/data/supabase/pictureReader.ts', 'src/data/supabase/assistant.ts', 'src/data/near/index.ts', 'src/data/near/kept.ts']

export const ahead = (): Plugin => {
  let wanted: readonly string[] = []
  let server = ''
  return {
    name: 'docflow-ahead',
    apply: 'build',
    configResolved({ env }) {
      const set = (name: string): boolean => ((env[name] as string | undefined) ?? '') !== ''
      server = (env.VITE_SUPABASE_URL as string | undefined) ?? ''
      wanted = ['src/main.tsx', ...(set('VITE_SUPABASE_URL') ? ACCOUNT : env.VITE_SHOWCASE === '1' ? [] : LOCAL)]
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (bundle === undefined) return html
        const chunks = Object.values(bundle).filter((file): file is Rollup.OutputChunk => file.type === 'chunk')
        const files = new Set<string>()
        const add = (chunk: Rollup.OutputChunk | undefined): void => {
          if (chunk === undefined || files.has(chunk.fileName) || chunk.isEntry) return
          files.add(chunk.fileName)
          for (const name of chunk.imports) add(chunks.find((each) => each.fileName === name))
        }
        for (const source of wanted) {
          const chunk = chunks.find(({ moduleIds }) => moduleIds.some((id) => id.endsWith(`/${source}`)))
          if (chunk === undefined) throw new Error(`${source} is named in tools/ahead.ts and is not in the build`)
          add(chunk)
        }
        const [look, href] = /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/.exec(html) ?? []
        if (look === undefined || href === undefined) throw new Error('the page has no stylesheet to put behind its first drawing')
        const link = (attrs: Record<string, string | boolean>) => ({ tag: 'link', attrs, injectTo: 'head' as const })
        return {
          html: html.replace(look, '').replace('</body>', `  ${look}\n  </body>`),
          tags: [
            ...(server === '' ? [] : [link({ rel: 'preconnect', href: new URL(server).origin, crossorigin: true })]),
            link({ rel: 'preload', as: 'style', href, crossorigin: true }),
            ...[...files].filter((name) => !html.includes(`"/${name}"`)).map((name) => link({ rel: 'modulepreload', crossorigin: true, href: `/${name}` })),
          ],
        }
      },
    },
  }
}
