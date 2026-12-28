/**
 * Tells the Worker which account this build is for (`worker/account.ts`): the
 * address and the public key, which are in the app's own files already.
 */
import type { Plugin } from 'vite'

export const accountFile = (): Plugin => {
  let source: string | null = null
  return {
    name: 'docflow-account',
    apply: 'build',
    configResolved({ env }) {
      const url = (env['VITE_SUPABASE_URL'] as string | undefined) ?? ''
      const key = (env['VITE_SUPABASE_ANON_KEY'] as string | undefined) ?? ''
      source = url === '' || key === '' ? null : JSON.stringify({ url: url.replace(/\/+$/, ''), key })
    },
    generateBundle() {
      if (source !== null) this.emitFile({ type: 'asset', fileName: 'account.json', source })
    },
  }
}
