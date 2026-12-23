# Putting DocFlow on Cloudflare Pages

Connect the repository in the Cloudflare dashboard (Workers & Pages, Create,
Pages, Connect to Git), then:

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variable | `NODE_VERSION` = `22` |

Leave `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` unset for the version
that keeps everything in the browser. Never set `VITE_SHOWCASE`: that is the
demo, and it forgets.

Nothing else is needed:

- **Addresses inside the app** (`/requests/...`) work because Pages answers an
  unknown path with `index.html` when there is no `404.html`. Do not add one.
- **Security headers** come from `dist/_headers`, written by the build.
- **The 25 MB file limit** is checked by the build, which fails first.
- **HTTPS** is on by default, and the app needs it: storage, offline use, the
  camera and the microphone are all refused without it.

**Pick the address once.** Records belong to the exact address they were made
on. Moving from `docflow.pages.dev` to your own domain later starts everybody
with an empty app, so set the custom domain before anyone uses it.

A new version is fetched the next time the app is opened with a connection,
and takes over once every tab of the old one has been closed.
