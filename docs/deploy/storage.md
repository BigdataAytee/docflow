# Where pictures are kept, and moving them to R2

Logos, signatures, delivery photos and pictures of enquiries are kept in the
database, inside each picture's own row. That needs nothing set up. A picture is
100 to 400 kB once shrunk, and Supabase's free database is 500 MB, so think about
moving at a thousand or two.

The app reaches them through one small interface, `FileStore` in
`src/data/files.ts`: `put`, `get`, `remove`. To use R2:

1. In Cloudflare, make a bucket, and add an `r2_buckets` binding to
   `wrangler.jsonc`, with a Worker (`main`) that answers `/files/<company>/<key>`.
2. The Worker must check the caller's Supabase token and that its
   `app_metadata.company_id` is the `<company>` in the address, for reading as
   well as writing. The bucket itself stays private.
3. Write the three functions over `fetch('/files/…')` and pass them where
   `src/data/supabase/repositories.ts` calls `createAssetRepository(db)`.

No migration: `assets` already has `remote_storage_key`, `mime` and `bytes`.
Nothing has to be moved either: each row says where its own picture is, so old
ones go on being read from the database.

Signatures given on a customer's link are written by the `public-link` function
and stay in the row.
