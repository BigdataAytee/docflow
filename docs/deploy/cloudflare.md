# Putting DocFlow on Cloudflare

A Worker that serves files, and answers two addresses of its own for the
assistant and for reading pictures (`docs/deploy/assistant.md`).
`wrangler.jsonc` is its whole configuration, and there is no key to set; its
`name` has to be the Worker's name in the dashboard. In the dashboard, open
the Worker, then Settings, Build:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Non-production branch deploy command | `npx wrangler preview` |
| Root directory | `/` |
| Build variable | `NODE_VERSION` = `22` |

The first deploy has to be of the production branch: a preview is a preview of
a Worker that exists.

Every other branch gets a preview address of its own, and the live address does
not change until the production branch does.

For accounts, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build
variables (`docs/deploy/sign-in.md`). Without them everything is kept in the
browser and there is no sign-in. Never set `VITE_SHOWCASE`: that is the
demo, and it forgets.

Nothing else is needed:

- **Addresses inside the app** (`/requests/...`) work because of
  `not_found_handling` in `wrangler.jsonc`. Without it, refreshing one is a 404.
- **Security headers** come from `dist/_headers`, written by the build.
- **The 25 MB file limit** is checked by the build, which fails first.
- **HTTPS** is on by default, and the app needs it: storage, offline use, the
  camera and the microphone are all refused without it.

**Pick the address once.** Records belong to the exact address they were made
on. Moving from the `workers.dev` address to your own domain later starts everybody
with an empty app, so set the custom domain before anyone uses it.

A new version is fetched when the app is opened, or come back to, with a
connection, and takes over by itself: the page moves on to it the next time it
is on Home with nothing being typed or open. Where a browser still shows an old
one, open `/read/7.0.0/update` on the same address: it lets go of the old copy of
the app, not of any record (`tools/update.ts`).
