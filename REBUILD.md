# Rebuilding DocFlow from nothing

For whoever has this folder and none of the people who made it. Everything
below was done from a clean copy on 26 December 2026.

## What you need

* This repository, whole. `package-lock.json` matters as much as the code.
* Node 22 (`.nvmrc`). It was built with 22.24.0 and npm 10.9.9.
* A connection, the first time. `npm ci` fetches the libraries, and
  `npm run build` fetches the listening model (about 40 MB from Hugging Face,
  checked against a hash in `tools/hearing.ts`, kept in `.cache/`).

```bash
npm ci
npm run verify     # types, lint, build, policy, tests
npm run preview    # the built app, on this machine
```

`dist/` is the whole app: files, no server. Any host that serves files over
HTTPS and answers an unknown address with `index.html` will do.
`docs/deploy/cloudflare-pages.md` is the one in use.

**Keep a copy of what the internet may lose.** Once a year, put `node_modules`,
`.cache` and `dist` in an archive beside the backups. With those three nothing
has to be fetched, and `dist` alone is a working app.

## The two ways it runs

| | Nothing set | With an account server |
| --- | --- | --- |
| Records are | in the browser (SQLite) | in Postgres |
| Works offline | yes | no, and it should: see OPEN DEFECT in `PLAN.md` |
| Needs | a file host | that, and a Supabase project |
| Set at build | nothing | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |

Never set `VITE_SHOWCASE` for real use. It is the demo, and it forgets.

## The server, if there is one

Postgres, with sign-in and five functions. It is Supabase, which can also be
run on a machine of your own.

1. Run every file in `supabase/migrations`, in order. They are plain SQL.
   **On a throwaway project first.** On 26 December 2026, `0034` to `0043` had
   run only on the empty databases the tests make, never on a hosted one or
   over real records. Go on to the real project when all of them have run and
   step 4 passes, and take a backup of it before you start.
2. Deploy `supabase/functions/*`.
3. Give the functions their keys, as secrets and never in this repository:

| Secret | For | Without it |
| --- | --- | --- |
| `GOOGLE_VISION_KEY` | reading pictures of enquiries | read on the device |
| `GOOGLE_VISION_MONTHLY_LIMIT` | the most it may read | the number in the code |
| `ANTHROPIC_API_KEY` | the assistant | no assistant |
| `ASSISTANT_MODEL`, `ASSISTANT_PRICES`, `ASSISTANT_MONTHLY_USD` | which model, what it costs, the most to spend | the values in the code |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are put there by Supabase.

4. Prove it: `npm run test:rls` against any empty Postgres (`DATABASE_URL`)
   checks that one business can never see another's records.

## Getting records back

Settings → Data & sync saves everything as one file of plain JSON. An empty
app offers to put it back, and puts back all of it or none.

The file is readable without this app. Money is in whole minor units (kobo,
pence): `950000` with `NGN` is ₦9,500.00. `meta.version` says which shape it is
(`src/features/export/archive.ts`). An issued document carries its own labels
and totals, and its PDF is worked out from those.

A browser's own copy is one database in the browser's private storage, kept
for one exact web address. **A new address is an empty app**: save a backup at
the old one first. The tables are in `src/data/sqlite/schema.ts`.

## What is somebody else's

Each is spoken to from one place, so replacing it is changing that place.
`src/sweeps/libraries.test.ts` fails if a second place appears, or a version
stops being exact.

| Library | What it does | The one place | If it goes |
| --- | --- | --- | --- |
| `react`, `react-dom`, `react-router-dom` | the screens | everywhere | the pinned versions go on working |
| `@sqlite.org/sqlite-wasm` | records in the browser | `src/data/sqlite/store.worker.ts` | any SQLite that runs in a page |
| `@supabase/supabase-js` | accounts | `src/data/supabase/` | another folder answering `src/data/repositories/types.ts` |
| `tesseract.js` | reads words in pictures | `src/features/capture/ocr.ts` | type it in |
| `pdfjs-dist` | opens PDFs that arrive | `src/features/requests/files/pdf.ts` | the file is still kept |
| `libheif-js` | opens iPhone photos | `tools/heic-worker.js` | send a JPEG |
| `zxing-wasm` | reads barcodes | `src/web/barcode.ts` | type the item |
| `wasm-feature-detect` | picks the engine a phone can run | `src/web/offline.ts` | fetch all three |
| `@huggingface/transformers` | hears speech | `src/features/capture/hear.worker.ts` | type it |

Making a PDF uses no library: the browser draws and prints it (`src/pdf`,
`src/share`). Google and Anthropic are each called from one function on the
server, and the app works without either.

## Bringing it up to date

One library at a time. Change the number, `npm install`, then `npm run verify`,
`npm run test:browser`, `npm run test:buttons` and `npm run test:speed`. Some engines have their version in their
address too (`src/web/engine-paths.ts`); the build stops and says so.

## What cannot be rebuilt from here

The keys, the domain name, the accounts at Cloudflare, Supabase, Google and
Anthropic, and everybody's records. Write down who holds each, somewhere other
than here.
