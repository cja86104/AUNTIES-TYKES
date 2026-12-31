/**
 * Fetches the entrance export (blueprint Phase 1). CANDIDATE ONLY; browser
 * only; see asset.ts. Rejects with the reason, so the lab can show it.
 */
import { CANDIDATE_MARK, decodeEntrance, type EntranceAsset } from './asset.ts'

export async function loadEntrance(file: 'entrance' | 'architecture' | 'trees' | 'garden' | 'interior' = 'entrance'): Promise<EntranceAsset> {
  const urls = {
    entrance: new URL('./entrance.bin', import.meta.url),
    architecture: new URL('./architecture.bin', import.meta.url),
    interior: new URL('./interior.bin', import.meta.url),
    garden: new URL('./garden.bin', import.meta.url),
    trees: new URL('./trees.bin', import.meta.url),
  }
  const response = await fetch(urls[file])
  if (!response.ok) throw new Error(`[${CANDIDATE_MARK}] ${file}.bin: the server answered ${response.status}`)
  const data = await response.arrayBuffer()
  try {
    return decodeEntrance(data)
  } catch (error) {
    if (error instanceof Error) error.message = error.message.replace('entrance.bin:', file + '.bin:')
    throw error
  }
}
