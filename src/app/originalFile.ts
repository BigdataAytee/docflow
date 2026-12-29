/** The file somebody sent, handed back as it came. */
import type { Repositories } from '../data/repositories'
import type { PageFile } from '../domain/requests/types'
import { saveFile } from '../share/save'

export async function saveOriginal(repositories: Repositories, file: PageFile, otherwise: string): Promise<boolean> {
  if (file.assetId === undefined) return false
  const asset = await repositories.assets.get(file.assetId)
  if (asset === null) return false
  const { fileBytes } = await import('../features/requests/files/small')
  return saveFile({ name: file.name === '' ? otherwise : file.name, mimeType: file.type, bytes: await fileBytes(asset.dataUrl, file) })
}
