/**
 * What a scene builder hands the host (Tykes World T2.4). Pure types.
 */
import type { SceneBuffer } from './geometry.ts'
import type { Camera } from './matrix.ts'
import type { Layout, Side, Vec3 } from './types.ts'

/**
 * A lettered face: its centre, its turn about the vertical (radians, as
 * geometry.ts turnY: 0 faces +z) and its width and height in world units.
 * The door sign's frame is where it hangs with the door shut.
 */
export interface LetterFrame {
  center: Vec3
  turn: number
  width: number
  height: number
}

export interface SceneSpec {
  buffer: SceneBuffer
  /** Where the camera rests. */
  camera: Camera
  /** The camera along a walk-through, 0 to 1 (the landing's variant B). */
  cameraAt?: (progress: number) => Camera
  /** Fog starts and is full at these distances from the eye. */
  fog: readonly [number, number]
  /** The box particles fall through. */
  particleBounds: { min: Vec3; max: Vec3 }
  /** Where leaves and petals fall: round the tree. Defaults to particleBounds. */
  leafBounds?: { min: Vec3; max: Vec3 }
  /** How far the eye drifts with the pointer. */
  parallax: number
  /** Front-facing rectangles for the photo and the open sign's lettering (x0, y0, x1, y1). */
  decals?: { photo: readonly [number, number, number, number]; sign?: readonly [number, number, number, number] }
  /** The two lettered faces (TAG.board, then TAG.doorSign), painted from one texture. */
  lettering?: { board: LetterFrame; doorSign: LetterFrame }
  /** String-light bulbs, in the particle stride (stringLights.ts); shown only in the lights season. */
  lights?: Float32Array
  /** The front door that swings open when clicked: its hinge (left edge, at the wall). */
  door?: { hinge: Vec3 }
  /** Named points: hotspot positions, and e2e probe targets. */
  anchors: Readonly<Record<string, Vec3>>
  /** Where each assistant lives in this scene (spec §3); Ro joins the office in T6. */
  assistants: ReadonlyArray<{ id: string; room: string; anchor: string }>
}

export type SceneBuilder = (options: { side: Side; layout: Layout }) => SceneSpec
