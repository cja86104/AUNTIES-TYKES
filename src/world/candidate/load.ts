/**
 * Fetches the entrance export (blueprint Phase 1). CANDIDATE ONLY; browser
 * only; see asset.ts. Rejects with the reason, so the lab can show it.
 */
import { CANDIDATE_MARK, decodeEntrance, type EntranceAsset } from './asset.ts'

export async function loadEntrance(): Promise<EntranceAsset> {
  const response = await fetch(new URL('./entrance.bin', import.meta.url))
  if (!response.ok) throw new Error(`[${CANDIDATE_MARK}] entrance.bin: the server answered ${response.status}`)
  return decodeEntrance(await response.arrayBuffer())
}
