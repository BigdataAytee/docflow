/**
 * Where the picture itself is kept, apart from the record of it.
 *
 * Today that is the record's own row. Cloudflare R2, or any other store, is one
 * more object with these three functions, handed to `createAssetRepository`;
 * no screen changes, and pictures already kept in rows go on being read from
 * them (`docs/deploy/storage.md`).
 */
export interface FileStore {
  /** Keeps a `data:` URL under this key. The same key again keeps the same thing. */
  put(key: string, dataUrl: string): Promise<void>
  /** The same `data:` URL back. */
  get(key: string): Promise<string>
  remove(key: string): Promise<void>
}
