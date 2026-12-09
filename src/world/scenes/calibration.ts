/**
 * The calibration scene (Tykes World T2.5): a plain house, roof, path and one
 * tree, built only from the T2.1 primitives. It proves the engine (sky, light,
 * seasons, snow, windows, the sign) before any real scene exists. Used by the
 * dev-only lab; never shipped as a real scene. Pure.
 */
import { blob, box, cylinder, ellipseShadow, gableRoof, merge, TAG, type MeshPart } from '../geometry.ts'
import { PALETTE } from '../palette.ts'
import type { SceneSpec } from '../sceneSpec.ts'
import type { Rgb } from '../types.ts'

export function calibrationScene(): SceneSpec {
  const parts: { part: MeshPart; color: Rgb; tag: number; seed: number }[] = []
  const add = (part: MeshPart, color: Rgb, tag: number = TAG.solid, seed = 1) => parts.push({ part, color, tag, seed })

  // Ground and path
  add(box([40, 0.2, 30], [0, -0.1, 0]), PALETTE.grass)
  add(box([1.4, 0.04, 6], [0.6, 0.02, 4.2]), PALETTE.path)

  // The house: walls, door, two windows, the sign, the roof and its snow cap
  add(box([5, 2.6, 4], [0, 1.3, 0]), PALETTE.wall)
  add(box([1, 1.8, 0.08], [0.6, 0.9, 2.02]), PALETTE.door)
  add(box([0.9, 0.8, 0.06], [-1.4, 1.5, 2.03]), PALETTE.window, TAG.window)
  add(box([0.9, 0.8, 0.06], [2.0, 1.5, 2.03]), PALETTE.window, TAG.window)
  add(box([0.7, 0.3, 0.05], [0.6, 2.1, 2.06]), PALETTE.sign, TAG.sign)
  add(gableRoof(5, 4, 1.6, 0.35, [0, 2.6, 0]), PALETTE.roof)
  add(gableRoof(5.02, 4.02, 1.6, 0.37, [0, 2.66, 0]), PALETTE.snow, TAG.snowCap, 3)

  // The tree: trunk, three canopy lumps, a shadow
  add(cylinder(0.28, 2.4, 7, [-4.2, 0, 2.2]), PALETTE.trunk)
  add(blob(1.6, 2, 11, 0.85, [-4.2, 3.4, 2.2]), PALETTE.canopyGold, TAG.canopy, 21)
  add(blob(1.1, 2, 12, 0.85, [-3.3, 2.9, 2.9]), PALETTE.canopyOrange, TAG.canopy, 22)
  add(blob(1.1, 2, 13, 0.85, [-5.0, 3.0, 1.6]), PALETTE.canopyRose, TAG.canopy, 23)
  add(ellipseShadow(2.2, 1.6, 0.012, [-4.0, 0, 2.4]), PALETTE.grassShade, TAG.shadow)
  add(ellipseShadow(3.4, 2.8, 0.011, [0.3, 0, 0.4]), PALETTE.grassShade, TAG.shadow)

  return {
    buffer: merge(parts),
    camera: { eye: [6.5, 4.2, 12.5], target: [-0.6, 1.9, 0], fov: 40 },
    fog: [16, 42],
    particleBounds: { min: [-9, 0, -5], max: [8, 7, 7] },
    parallax: 0.35,
    anchors: {
      canopy: [-4.2, 3.6, 2.2],
      roof: [0.8, 3.75, 0.6],
      sky: [0, 12, -20],
      door: [0.6, 0.9, 2.05],
    },
    assistants: [],
  }
}
