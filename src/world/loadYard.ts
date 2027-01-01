/**
 * Fetches the finished Yard (yardFile.ts) once per visit. Browser only. A
 * browser that cannot unpack it, a failed download or a bad file rejects, and
 * the visitor gets the plain landing (WorldHost.ts).
 */
import { restCamera } from './camera.ts'
import { journeyCamera } from './journey.ts'
import type { SceneSpec } from './sceneSpec.ts'
import { decodeYard } from './yardFile.ts'

async function fetchYard(): Promise<SceneSpec> {
  const response = await fetch(new URL('./yard.bin', import.meta.url))
  if (!response.ok || response.body === null) throw new Error(`yard.bin: the server answered ${response.status}`)
  const plain = new Response(response.body.pipeThrough(new DecompressionStream('gzip')))
  const portrait = window.matchMedia('(orientation: portrait)')
  return {
    ...decodeYard(await plain.arrayBuffer()),
    camera: restCamera('yard', 'window'),
    cameraAt: (progress) => journeyCamera(progress, portrait.matches),
  }
}

let yard: Promise<SceneSpec> | null = null

export function loadYard(): Promise<SceneSpec> {
  yard ??= fetchYard().catch((error: unknown) => {
    // A later visit to the landing may try again.
    yard = null
    throw error
  })
  return yard
}
