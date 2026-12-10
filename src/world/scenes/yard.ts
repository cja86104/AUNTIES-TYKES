/**
 * The Yard (Tykes World T3.1; remodelled 2026-12-05 as the owner's own house,
 * design docs/superpowers/specs/2026-12-05-yard-her-house-design.md): a long,
 * low ranch with white siding and navy shutters, brick under the triple
 * window, a dark door under a striped awning, a bay window holding the
 * rainbow photo, a carport, her red Japanese maple, evergreens, tall trees
 * behind, a striped lawn, the sidewalk and the driveway. Only the T2.1
 * builders and the owner's palette. Pure and deterministic for a seed. No
 * house number or anything else that pins the address.
 *
 * Units are roughly metres; y is up, the front of the house faces +z, the
 * camera looks in from the front right:
 *   house 13 × 7 at the origin · carport on its right end · driveway down to
 *   the street at x 8.5 · sidewalk at z 11 · maple at x -9.3, z 6.2 ·
 *   the "Auntie's Tykes" sign on the lawn by the sidewalk at x 1.6, z 9.35,
 *   turned to face the walk's first view · the welcome paragraph on the sign
 *   hanging on the front door · the builder's lawn sign past the driveway at
 *   x 11.2, z 8.4 · string lights (12-01 to 01-06) · tall trees
 *   and a spruce behind · hills and clouds
 */
import { restCamera, YARD_KEYFRAMES, yardCamera } from '../camera.ts'
import { beam, blob, box, cone, cylinder, ellipseShadow, gableRoof, merge, patch, plaque, seeded, TAG, turnY, type MeshPart } from '../geometry.ts'
import { PALETTE } from '../palette.ts'
import type { Lettering, SceneSpec } from '../sceneSpec.ts'
import { LightString } from '../stringLights.ts'
import type { Rgb, Vec3 } from '../types.ts'

interface Piece {
  part: MeshPart
  color: Rgb
  tag: number
  seed: number
}

const HOUSE = { width: 13, depth: 7, height: 2.6, rise: 1.15, overhang: 0.7 } as const
const FRONT = HOUSE.depth / 2

/** Where everything is: the tests and the later sections read this. */
export const YARD_LAYOUT = Object.freeze({
  house: HOUSE,
  front: FRONT,
  door: { x: -0.6, width: 0.95, height: 2.0 },
  tripleWindow: { x: -4.0, y: 1.65 },
  bay: { x: 3.2, width: 3.0, out: 0.55 },
  carport: { x0: HOUSE.width / 2, x1: HOUSE.width / 2 + 3.3 },
  driveway: { x: 8.5, width: 3.2 },
  sidewalkZ: 11,
  maple: [-9.3, 0, 6.2] as Vec3,
  /** The yard sign: where its two posts stand (between them), its board's size and height. */
  yardSign: { x: 1.6, z: 9.35, width: 1.5, height: 0.375, bottom: 0.55 },
  /** The sign hanging on the front door: its plaque's size and middle height. */
  doorSign: { width: 0.74, height: 0.6, y: 1.64 },
  /** The builder's lawn sign (Allen Code Co., with the client's permission), on the lawn past the driveway. */
  builderSign: { x: 11.2, z: 8.4, width: 0.66, height: 0.44, bottom: 0.32 },
})

/** The turn (as turnY) that faces a sign at (x, z) toward the walk's first view, so it reads from the start. */
export function facingStart(x: number, z: number): number {
  const eye = YARD_KEYFRAMES[0]?.eye ?? [0, 0, 1]
  return Math.atan2(eye[0] - x, eye[2] - z)
}

export function buildYard(seed: number): SceneSpec {
  const L = YARD_LAYOUT
  const pieces: Piece[] = []
  let next = seed * 1000
  const add = (part: MeshPart, color: Rgb, tag: number = TAG.solid) => {
    next += 1
    pieces.push({ part, color, tag, seed: next })
  }
  const random = seeded(seed)

  /* ------------------------------ the land -------------------------------- */
  add(box([90, 0.2, 80], [0, -0.1, -8]), PALETTE.grass)
  add(blob(10, 2, seed + 1, 0.32, [-17, -1.2, -30]), PALETTE.hill)
  add(blob(13, 2, seed + 2, 0.3, [13, -1.8, -36]), PALETTE.hillFar)
  add(blob(15, 2, seed + 3, 0.28, [-3, -2, -42]), PALETTE.hillFar)

  // Mown stripes across the front lawn (left of the driveway).
  const lawnRight = L.driveway.x - L.driveway.width / 2
  for (let z = FRONT + 1.4, i = 0; z < L.sidewalkZ - 0.9; z += 1.1, i += 1) {
    if (i % 2 === 0) add(box([lawnRight + 16, 0.004, 0.55], [(lawnRight - 16) / 2, 0.008, z]), PALETTE.grassStripe)
  }

  // The sidewalk in slabs, the grass strip, the curb and the street.
  for (let x = -24; x < 24; x += 1.5) add(box([1.47, 0.06, 1.5], [x + 0.75, 0.03, L.sidewalkZ]), PALETTE.sidewalk)
  add(box([60, 0.12, 0.25], [0, 0.06, L.sidewalkZ + 2.0]), PALETTE.sidewalk)
  add(box([60, 0.03, 9], [0, 0.015, L.sidewalkZ + 6.6]), PALETTE.street)

  // The driveway, from the back of the carport to the street.
  const driveFrom = -FRONT
  const driveTo = L.sidewalkZ + 2.15
  add(box([L.driveway.width, 0.035, driveTo - driveFrom], [L.driveway.x, 0.018, (driveFrom + driveTo) / 2]), PALETTE.asphalt)

  // Snow on the lawns only (the drive and the walk are shovelled).
  add(patch([[-24, 0.02, L.sidewalkZ - 0.8], [lawnRight, 0.02, L.sidewalkZ - 0.8], [lawnRight, 0.02, -16], [-24, 0.02, -16]], [0, 1, 0], 1, 1), PALETTE.snow, TAG.lawnSnow)
  const lawnFar = L.driveway.x + L.driveway.width / 2
  add(patch([[lawnFar, 0.02, L.sidewalkZ - 0.8], [24, 0.02, L.sidewalkZ - 0.8], [24, 0.02, -16], [lawnFar, 0.02, -16]], [0, 1, 0], 1, 1), PALETTE.snow, TAG.lawnSnow)

  /* ------------------------------ the house ------------------------------- */
  add(box([HOUSE.width + 0.2, 0.25, HOUSE.depth + 0.2], [0, 0.125, 0]), PALETTE.stone)
  add(box([HOUSE.width, HOUSE.height, HOUSE.depth], [0, HOUSE.height / 2, 0]), PALETTE.wall)
  // One roof over the house and the carport, with wide white eaves.
  const roofWidth = L.carport.x1 + HOUSE.width / 2
  const roofX = (L.carport.x1 - HOUSE.width / 2) / 2
  add(gableRoof(roofWidth, HOUSE.depth, HOUSE.rise, HOUSE.overhang, [roofX, HOUSE.height, 0]), PALETTE.roof)
  const wx = roofWidth / 2 + HOUSE.overhang
  const wz = FRONT + HOUSE.overhang
  add(box([wx * 2, 0.2, 0.07], [roofX, HOUSE.height - 0.06, wz + 0.03]), PALETTE.trim)
  add(box([wx * 2, 0.2, 0.07], [roofX, HOUSE.height - 0.06, -wz - 0.03]), PALETTE.trim)
  const lift = 0.06
  const eave = HOUSE.height + lift
  const ridge = HOUSE.height + HOUSE.rise + lift
  add(patch([[roofX - wx, eave, wz], [roofX + wx, eave, wz], [roofX + wx, ridge, 0], [roofX - wx, ridge, 0]], [0, wz, HOUSE.rise], 1, 1), PALETTE.snow, TAG.roofSnow)
  add(patch([[roofX + wx, eave, -wz], [roofX - wx, eave, -wz], [roofX - wx, ridge, 0], [roofX + wx, ridge, 0]], [0, wz, -HOUSE.rise], 1, 1), PALETTE.snow, TAG.roofSnow)

  // Faint siding lines across the front.
  for (let y = 0.4; y < HOUSE.height - 0.1; y += 0.3) add(box([HOUSE.width, 0.025, 0.012], [0, y, FRONT + 0.006]), PALETTE.sidingLine)

  // Brick under the triple window, from the left end to the ivy.
  const brickRight = L.door.x - 0.8
  add(box([brickRight + HOUSE.width / 2, 1.0, 0.08], [(brickRight - HOUSE.width / 2) / 2, 0.5, FRONT + 0.04]), PALETTE.brick)

  const shutters = (x: number, y: number, halfWidth: number, height: number, z: number) => {
    add(box([0.42, height, 0.06], [x - halfWidth - 0.27, y, z]), PALETTE.shutter)
    add(box([0.42, height, 0.06], [x + halfWidth + 0.27, y, z]), PALETTE.shutter)
  }

  // The triple window.
  const tw = L.tripleWindow
  add(box([2.9, 1.3, 0.06], [tw.x, tw.y, FRONT + 0.03]), PALETTE.trim)
  for (const dx of [-0.9, 0, 0.9]) {
    add(box([0.8, 1.12, 0.06], [tw.x + dx, tw.y, FRONT + 0.05]), PALETTE.window, TAG.window)
    add(box([0.8, 0.05, 0.04], [tw.x + dx, tw.y + 0.15, FRONT + 0.09]), PALETTE.trim)
  }
  for (const dx of [-0.45, 0.45]) add(box([0.1, 1.2, 0.05], [tw.x + dx, tw.y, FRONT + 0.09]), PALETTE.trim)
  shutters(tw.x, tw.y, 1.45, 1.3, FRONT + 0.04)

  // Her dark front door, its frame and knob. The door and knob are their own
  // part (TAG.door): the shader swings them out on the hinge when clicked, and
  // the warm hall shows behind.
  const door = L.door
  const hinge: Vec3 = [door.x - door.width / 2, 1.1, FRONT + 0.05]
  add(box([door.width + 0.2, door.height + 0.15, 0.06], [door.x, 0.25 + door.height / 2 + 0.07, FRONT + 0.02]), PALETTE.sidewalk)
  add(box([door.width, door.height, 0.02], [door.x, 0.25 + door.height / 2, FRONT + 0.055]), PALETTE.doorway)
  add(box([door.width, door.height, 0.08], [door.x, 0.25 + door.height / 2, FRONT + 0.11]), PALETTE.door, TAG.door)
  add(box([0.09, 0.09, 0.06], [door.x + door.width / 2 - 0.13, 1.25, FRONT + 0.17]), PALETTE.window, TAG.door)

  // The striped metal awning over the door, and its front valance.
  const stripes = 7
  const awningWidth = door.width + 0.6
  for (let i = 0; i < stripes; i += 1) {
    const x = door.x - awningWidth / 2 + (i + 0.5) * (awningWidth / stripes)
    add(beam([x, 2.55, FRONT + 0.02], [x, 2.22, FRONT + 0.78], awningWidth / stripes), i % 2 === 0 ? PALETTE.trim : PALETTE.awningStripe)
  }
  add(box([awningWidth, 0.14, 0.03], [door.x, 2.11, FRONT + 0.8]), PALETTE.awningStripe)

  // The stepping stones lead from the inside edge of the drive to the step.
  for (let i = 0; i <= 10; i += 1) {
    const t = i / 10
    const x = 6.55 + (door.x - 6.55) * t
    const z = 7.65 - 2.55 * t * t
    add(cylinder(0.34, 0.075, 7, [x, 0, z]), PALETTE.stone)
  }

  // The concrete step.
  add(box([1.7, 0.22, 1.0], [door.x, 0.11, FRONT + 0.5]), PALETTE.sidewalk)
  add(box([1.7, 0.11, 0.38], [door.x, 0.055, FRONT + 1.19]), PALETTE.sidewalk)

  // The sign hanging on the door, on a ribbon from a nail near the top. It
  // swings open with the door (TAG.doorSign; the ribbon and nail ride TAG.door).
  const ds = L.doorSign
  const doorFace = FRONT + 0.15
  const doorSignCenter: Vec3 = [door.x, ds.y, doorFace + 0.03]
  add(plaque(ds.width, ds.height, 0.08, 0.03, 4, doorSignCenter), PALETTE.signBoard, TAG.doorSign)
  const nail: Vec3 = [door.x, 2.12, doorFace + 0.02]
  for (const side of [-1, 1]) {
    add(beam([door.x + side * (ds.width / 2 - 0.1), ds.y + ds.height / 2 - 0.02, doorFace + 0.025], nail, 0.022), PALETTE.ribbon, TAG.door)
  }
  add(box([0.05, 0.05, 0.03], nail), PALETTE.ribbon, TAG.door)

  // A fixed porch sconce above the mailbox, clear of the swinging door.
  const porchLight: Vec3 = [door.x + 0.7, 1.98, FRONT + 0.32]
  const [lx, ly, lz] = porchLight
  add(box([0.14, 0.23, 0.28], [lx, ly, FRONT + 0.14]), PALETTE.shutter)
  add(box([0.16, 0.21, 0.16], porchLight), PALETTE.bulbWhite, TAG.porchGlass)
  for (const dy of [-0.12, 0.12]) {
    add(box([0.21, 0.04, 0.21], [lx, ly + dy, lz]), PALETTE.shutter)
  }

  // The mailbox on the wall right of the door, with its little flag.
  const mailbox: Vec3 = [door.x + 0.95, 1.6, FRONT + 0.09]
  add(box([0.34, 0.42, 0.16], mailbox), PALETTE.mailbox)
  add(box([0.03, 0.16, 0.2], [mailbox[0] + 0.19, mailbox[1] + 0.12, mailbox[2] + 0.02]), PALETTE.flag, TAG.flag)

  // Ivy climbing between the brick and the door.
  for (let y = 0.35; y < 2.55; y += 0.32) {
    add(blob(0.24 + random() * 0.06, 1, seed * 71 + Math.round(y * 10), 0.9, [door.x - 0.82 + (random() - 0.5) * 0.12, y, FRONT + 0.12]), PALETTE.ivy)
  }

  // The bay window, standing out from the wall on brackets, with its little
  // brown roof. Its big centre pane holds the rainbow photo, as if it hangs
  // in the room behind the glass.
  const bay = L.bay
  const bayFront = FRONT + bay.out
  add(box([bay.width, 1.55, bay.out], [bay.x, 1.7, FRONT + bay.out / 2]), PALETTE.trim)
  const photo = { x: bay.x, y: 1.7, width: 1.9, height: 1.3 } as const
  add(box([photo.width, photo.height, 0.04], [photo.x, photo.y, bayFront + 0.02]), PALETTE.wall, TAG.photo)
  for (const side of [-1, 1]) {
    const x = bay.x + side * (photo.width / 2 + 0.29)
    add(box([0.42, photo.height, 0.04], [x, photo.y, bayFront + 0.02]), PALETTE.window, TAG.window)
    add(box([0.04, photo.height, bay.out - 0.12], [bay.x + side * (bay.width / 2 + 0.01), photo.y, FRONT + bay.out / 2]), PALETTE.window, TAG.window)
  }
  // Low enough to tuck under the main roof's overhang: a steeper one poked up through the shingles.
  add(gableRoof(bay.width + 0.1, bay.out * 2, 0.25, 0.12, [bay.x, 2.48, FRONT]), PALETTE.bonnet)
  for (const side of [-1, 1]) add(box([0.12, 0.22, bay.out], [bay.x + side * (bay.width / 2 - 0.3), 0.82, FRONT + bay.out / 2]), PALETTE.shutter)
  shutters(bay.x, 1.7, bay.width / 2, 1.55, FRONT + 0.04)

  /* ------------------------------ the carport ----------------------------- */
  const cp = L.carport
  const cpMid = (cp.x0 + cp.x1) / 2
  add(box([cp.x1 - cp.x0, 0.04, HOUSE.depth], [cpMid, 0.04, 0]), PALETTE.sidewalk)
  for (const z of [-FRONT + 0.2, 0, FRONT + 0.4]) add(cylinder(0.1, HOUSE.height, 8, [cp.x1 - 0.15, 0, z]), PALETTE.trim)
  // The white railing down its open side.
  const railX = cp.x1 - 0.15
  for (let z = -1.2; z <= FRONT + 0.3; z += 0.28) add(box([0.05, 0.85, 0.05], [railX, 0.45, z]), PALETTE.trim)
  add(beam([railX, 0.9, -1.25], [railX, 0.9, FRONT + 0.35], 0.08), PALETTE.trim)
  add(beam([railX, 0.12, -1.25], [railX, 0.12, FRONT + 0.35], 0.06), PALETTE.trim)

  /* ------------------------- hedges and ground cover ---------------------- */
  // Where the bushes and the maple's limbs are, for the string lights (no random draws).
  const shrubs: [number, Vec3][] = []
  const limbs: [Vec3, Vec3][] = []
  const shrub = (radius: number, at: Vec3) => {
    shrubs.push([radius, at])
    add(blob(radius, 1, Math.floor(random() * 1e6), 0.8, at), PALETTE.boxwood)
    add(blob(radius * 0.72, 1, Math.floor(random() * 1e6), 0.5, [at[0], at[1] + radius * 0.42, at[2]]), PALETTE.snow, TAG.snowCap)
  }
  for (let x = -5.9; x <= -2.2; x += 0.95) shrub(0.55, [x, 0.45, FRONT + 0.6])
  shrub(0.8, [door.x - 1.5, 0.62, FRONT + 0.75])
  for (let x = door.x + 1.25; x <= HOUSE.width / 2 - 0.3; x += 0.62) shrub(0.34, [x, 0.25, FRONT + 0.5 + (x > bay.x - 1.7 && x < bay.x + 1.7 ? 0.5 : 0)])

  /* ------------------------------ her maple ------------------------------- */
  const maple = L.maple
  const mapleTrunks: [Vec3, number][] = [
    [[maple[0] + 0.7, 2.3, maple[2] - 0.2], 0.34],
    [[maple[0] - 0.8, 2.1, maple[2] + 0.4], 0.3],
  ]
  const branch = (from: Vec3, to: Vec3, thickness: number) => {
    add(beam(from, to, thickness), PALETTE.trunk)
    add(beam([from[0], from[1] + thickness * 0.55, from[2]], [to[0], to[1] + thickness * 0.55, to[2]], thickness * 0.45), PALETTE.snow, TAG.snowCap)
  }
  add(cylinder(0.42, 0.4, 9, maple), PALETTE.trunk)
  const mapleTop = 3.9
  for (const [top, thickness] of mapleTrunks) {
    add(beam([maple[0], 0.2, maple[2]], top, thickness), PALETTE.trunk)
    // Limbs fan out low and wide, the Japanese-maple umbrella.
    for (let k = 0; k < 5; k += 1) {
      const angle = (k / 5) * Math.PI * 2 + top[0]
      const end: Vec3 = [top[0] + Math.cos(angle) * 2.0, mapleTop - 0.4 + random() * 0.6, top[2] + Math.sin(angle) * 1.8]
      branch(top, end, thickness * 0.55)
      limbs.push([top, end])
      const twig: Vec3 = [end[0] + Math.cos(angle) * 0.8, end[1] + 0.35, end[2] + Math.sin(angle) * 0.7]
      branch(end, twig, thickness * 0.3)
    }
  }
  const canopy: Vec3 = [maple[0], mapleTop, maple[2]]
  const leaves = (radius: number, offset: Vec3, detail = 1) => {
    const at: Vec3 = [canopy[0] + offset[0], canopy[1] + offset[1], canopy[2] + offset[2]]
    add(blob(radius, detail, Math.floor(random() * 1e6), 0.6, at), random() < 0.5 ? PALETTE.maple : PALETTE.mapleDeep, TAG.maple)
  }
  for (let k = 0; k < 9; k += 1) {
    const a = (k / 9) * Math.PI * 2
    leaves(1.35, [Math.cos(a) * 2.4, -0.25 + random() * 0.3, Math.sin(a) * 2.1], 2)
  }
  for (let k = 0; k < 5; k += 1) {
    const a = (k / 5) * Math.PI * 2 + 0.4
    leaves(1.25, [Math.cos(a) * 1.2, 0.65, Math.sin(a) * 1.1])
  }
  leaves(1.3, [0, 1.25, 0])
  for (let k = 0; k < 4; k += 1) {
    const a = (k / 4) * Math.PI * 2 + 0.8
    leaves(0.95, [Math.cos(a) * 3.3, -0.9, Math.sin(a) * 2.9])
  }
  add(ellipseShadow(3.8, 3.2, 0.013, [maple[0] + 0.4, 0, maple[2] + 0.3]), PALETTE.grassShade, TAG.shadow)

  /* ------------------------ tall trees and a spruce behind ----------------- */
  const autumn = [PALETTE.canopyGold, PALETTE.canopyOrange, PALETTE.canopyRose, PALETTE.canopyGold] as const
  const tallTree = (x: number, z: number, height: number) => {
    add(cylinder(0.32, height * 0.6, 8, [x, 0, z]), PALETTE.trunk)
    // These forks sit inside the summer crown and stay visible after leaf fall.
    const fork: Vec3 = [x, height * 0.59, z]
    for (let limb = 0; limb < 5; limb += 1) {
      const angle = x + limb * 2.4
      const dx = Math.cos(angle)
      const dz = Math.sin(angle)
      const elbow: Vec3 = [x + 1.15 * dx, fork[1] + 0.7 + limb * 0.32, z + dz]
      add(beam(fork, elbow, 0.24), PALETTE.trunk)
      for (const side of [-1, 1]) {
        const tip: Vec3 = [elbow[0] + dx + side * dz * 0.65, elbow[1] + 1.3 + limb * 0.15, elbow[2] + dz - side * dx * 0.65]
        add(beam(elbow, tip, 0.11), PALETTE.trunk)
      }
    }
    const lumps: [Vec3, number][] = [[[0, 0, 0], 2.6], [[1.6, -0.6, 0.6], 2.0], [[-1.7, -0.4, -0.3], 2.1], [[0.3, 1.6, -0.4], 1.9], [[-0.6, -1.4, 1.1], 1.7]]
    lumps.forEach(([o, r], i) => {
      add(blob(r, 1, Math.floor(random() * 1e6), 0.85, [x + o[0], height - 2.2 + o[1], z + o[2]]), autumn[i % autumn.length] ?? PALETTE.canopyGold, TAG.canopy)
    })
  }
  tallTree(-4.5, -8.5, 10.5)
  tallTree(1.0, -11.5, 11.5)
  tallTree(8.0, -9.0, 10)
  tallTree(-12.0, -6.5, 9)

  const spruce: Vec3 = [4.2, 0, -7.6]
  add(cylinder(0.3, 1.5, 7, spruce), PALETTE.trunk)
  for (let k = 0; k < 5; k += 1) {
    const radius = 2.4 - k * 0.42
    const baseY = 1.2 + k * 1.75
    add(cone(radius, 2.6, 10, [spruce[0], baseY, spruce[2]]), PALETTE.spruce)
    add(cone(radius * 0.8, 2.6 * 0.6, 10, [spruce[0], baseY + 2.6 * 0.42 + 0.03, spruce[2]]), PALETTE.snow, TAG.snowCap)
  }

  /* ------------- the yard sign by the sidewalk: "Auntie's Tykes" ----------- */
  // Two white posts and a white-framed charcoal board, turned to face the walk's first view.
  const ys = L.yardSign
  const turn = facingStart(ys.x, ys.z)
  const signPivot: Vec3 = [ys.x, 0, ys.z]
  const boardCenter: Vec3 = [ys.x, ys.bottom + ys.height / 2, ys.z]
  const turned = (part: MeshPart, color: Rgb, tag: number = TAG.solid) => add(turnY(part, turn, signPivot), color, tag)
  for (const side of [-1, 1]) {
    turned(box([0.12, ys.bottom + ys.height + 0.14, 0.12], [ys.x + side * (ys.width / 2 - 0.25), (ys.bottom + ys.height + 0.14) / 2, ys.z - 0.1]), PALETTE.signBoard)
  }
  turned(box([ys.width + 0.1, ys.height + 0.1, 0.05], [boardCenter[0], boardCenter[1], ys.z - 0.04]), PALETTE.trim)
  turned(box([ys.width, ys.height, 0.08], boardCenter), PALETTE.yardBoard, TAG.board)
  turned(box([ys.width + 0.1, 0.05, 0.16], [ys.x, ys.bottom + ys.height + 0.085, ys.z - 0.02]), PALETTE.snow, TAG.snowCap)
  turned(ellipseShadow(1.7, 0.45, 0.013, [ys.x, 0, ys.z]), PALETTE.grassShade, TAG.shadow)
  const ahead = (from: Vec3, by: number): Vec3 => [from[0] + Math.sin(turn) * by, from[1], from[2] + Math.cos(turn) * by]

  /* --------- the builder's lawn sign, like a contractor's out front -------- */
  // A near-black panel on two thin wire stakes, turned to the walk's first view.
  const bs = L.builderSign
  const builderTurn = facingStart(bs.x, bs.z)
  const builderPivot: Vec3 = [bs.x, 0, bs.z]
  const builderCenter: Vec3 = [bs.x, bs.bottom + bs.height / 2, bs.z]
  const builderPart = (part: MeshPart, color: Rgb, tag: number = TAG.solid) => add(turnY(part, builderTurn, builderPivot), color, tag)
  for (const side of [-1, 1]) {
    builderPart(box([0.035, bs.bottom + bs.height * 0.7, 0.035], [bs.x + side * (bs.width / 2 - 0.12), (bs.bottom + bs.height * 0.7) / 2, bs.z - 0.03]), PALETTE.builderStake)
  }
  builderPart(box([bs.width, bs.height, 0.025], builderCenter), PALETTE.builderPanel, TAG.builderSign)
  builderPart(box([bs.width, 0.035, 0.03], [bs.x, bs.bottom + 0.02, bs.z + 0.002]), PALETTE.builderOrange)
  builderPart(box([bs.width + 0.04, 0.03, 0.08], [bs.x, bs.bottom + bs.height + 0.015, bs.z]), PALETTE.snow, TAG.snowCap)
  builderPart(ellipseShadow(0.55, 0.2, 0.013, [bs.x, 0, bs.z]), PALETTE.grassShade, TAG.shadow)
  const builderAt = (u: number, v: number): Vec3 => [
    builderCenter[0] + Math.cos(builderTurn) * u + Math.sin(builderTurn) * 0.03,
    builderCenter[1] + v,
    builderCenter[2] - Math.sin(builderTurn) * u + Math.cos(builderTurn) * 0.03,
  ]

  const lettering: Lettering = {
    board: { center: boardCenter, turn, width: ys.width, height: ys.height },
    doorSign: { center: doorSignCenter, turn: 0, width: ds.width, height: ds.height },
    builderSign: { center: builderCenter, turn: builderTurn, width: bs.width, height: bs.height },
  }

  /* ---------------- the string lights (shown 12-01 through 01-06) ---------- */
  const lights = new LightString(seed * 313 + 7)
  // Along the front eave, scalloped between hooks (none on the ridge: the owner's call).
  lights.line([roofX - wx + 0.15, HOUSE.height - 0.16, wz + 0.1], [roofX + wx - 0.15, HOUSE.height - 0.16, wz + 0.1], 0.3, 0.07)
  // None round the door or the windows (the owner's call: too many lights competing).
  // Up the carport post by the driveway.
  lights.spiral([cp.x1 - 0.15, 0.15, FRONT + 0.4], HOUSE.height - 0.2, 0.15, 0.1)
  // Through her maple: up both trunks and out along the main limbs.
  for (const [top] of mapleTrunks) lights.wrap([maple[0], 0.35, maple[2]], top, 0.24, 0.2)
  for (const [from, to] of limbs) lights.wrap(from, to, 0.12, 0.26)
  // Over every bush.
  for (const [radius, at] of shrubs) lights.drape(at, radius, 0.8)
  // Round the yard sign's frame, just in front of it.
  const signRight: Vec3 = [Math.cos(turn), 0, -Math.sin(turn)]
  const onSign = (u: number, v: number): Vec3 => {
    const front = ahead(boardCenter, 0.08)
    return [front[0] + signRight[0] * u, front[1] + v, front[2] + signRight[2] * u]
  }
  const hw = ys.width / 2 + 0.11
  const hh = ys.height / 2 + 0.11
  lights.loop([onSign(-hw, -hh), onSign(hw, -hh), onSign(hw, hh), onSign(-hw, hh)], 0.17)

  /* -------------------------------- clouds -------------------------------- */
  for (const [x, y, z] of [[-9, 13.5, -26], [3, 15, -30], [12, 13, -24]] as const) {
    add(blob(2.2, 1, seed * 53 + x, 0.5, [x, y, z]), PALETTE.cloud)
    add(blob(1.6, 1, seed * 59 + x, 0.5, [x + 2.1, y - 0.3, z + 0.4]), PALETTE.cloud)
    add(blob(1.4, 1, seed * 61 + x, 0.5, [x - 1.9, y - 0.4, z - 0.2]), PALETTE.cloud)
  }

  return {
    buffer: merge(pieces),
    camera: restCamera('yard', 'window'),
    cameraAt: yardCamera,
    fog: [30, 85],
    particleBounds: { min: [-16, 0, -6], max: [12, 10, 14] },
    decals: {
      photo: [photo.x - photo.width / 2, photo.y - photo.height / 2, photo.x + photo.width / 2, photo.y + photo.height / 2],
    },
    lettering,
    porchLight,
    lights: lights.done(),
    leafBounds: { min: [maple[0] - 5, 0, maple[2] - 4.6], max: [maple[0] + 5, mapleTop + 2.8, maple[2] + 4.6] },
    parallax: 0.4,
    anchors: {
      door: [door.x, 1.25, FRONT + 0.15],
      // The door's click area (landing): its top-left and bottom-right corners.
      doorTopLeft: [door.x - door.width / 2, 0.25 + door.height, FRONT + 0.15],
      doorBottomRight: [door.x + door.width / 2, 0.25, FRONT + 0.15],
      mailbox,
      mailboxFlag: [mailbox[0] + 0.19, mailbox[1] + 0.12, mailbox[2] + 0.12],
      // The middle of each sign's lettered face, just in front of it.
      yardSign: ahead(boardCenter, 0.05),
      doorSign: [doorSignCenter[0], doorSignCenter[1], doorSignCenter[2] + 0.02],
      builderSign: builderAt(0, 0),
      // The builder's sign's link area (landing): its face's top-left and bottom-right corners.
      builderTopLeft: builderAt(-bs.width / 2, bs.height / 2),
      builderBottomRight: builderAt(bs.width / 2, -bs.height / 2),
      tree: canopy,
      porchWall: [photo.x, photo.y, bayFront + 0.05],
      // Plain siding right of the bay (the missing-photo check), between two lines.
      wallPlain: [bay.x + 2.45, 1.15, FRONT + 0.01],
      window: [tw.x, tw.y - 0.2, FRONT + 0.09],
      carport: [cpMid, 1.2, 1.5],
      roof: [-2.5, HOUSE.height + HOUSE.rise * 0.55, FRONT * 0.45],
      // Open sky just above the far hills, for the dawn-glow probe.
      skyLow: [20, 8, -55],
    },
    door: { hinge },
    assistants: [],
  }
}
