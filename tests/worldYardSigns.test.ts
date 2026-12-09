/**
 * The Yard's two lettered signs (owner's request, 2026-12-09): the open/closed
 * sign is gone; "Welcome to your" stands on the lawn by the sidewalk, turned
 * to the walk's first view, and "Auntie's Tykes" hangs on the front door.
 * Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { YARD_KEYFRAMES } from '../src/world/camera.ts'
import { box, plaque, STRIDE, TAG, turnY } from '../src/world/geometry.ts'
import { cssColor, LETTERING, letterRows } from '../src/world/lettering.ts'
import { transformPoint, viewProjectionFor } from '../src/world/matrix.ts'
import { PALETTE } from '../src/world/palette.ts'
import { buildYard, facingStart, YARD_LAYOUT as L } from '../src/world/scenes/yard.ts'

const yard = buildYard(1)
const { vertices, vertexCount } = yard.buffer
const at = (i: number, k: number) => vertices[i * STRIDE + k] ?? NaN
const tagged = (tag: number): number[] => {
  const found: number[] = []
  for (let i = 0; i < vertexCount; i += 1) if (Math.abs(at(i, 9) - tag) < 0.01) found.push(i)
  return found
}
const close = (a: number, b: number, tolerance = 1e-4) => Math.abs(a - b) < tolerance

void describe('plaque and turnY', () => {
  void it('makes a rounded slab of the asked size, its face toward +z', () => {
    const part = plaque(0.8, 0.3, 0.08, 0.04, 4, [1, 2, 3])
    const xs: number[] = []
    const ys: number[] = []
    let front = 0
    for (let i = 0; i < part.positions.length; i += 3) {
      xs.push(part.positions[i] ?? NaN)
      ys.push(part.positions[i + 1] ?? NaN)
      if (close(part.normals[i + 2] ?? 0, 1) && close(part.positions[i + 2] ?? 0, 3.02)) front += 1
    }
    assert.ok(close(Math.min(...xs), 0.6) && close(Math.max(...xs), 1.4))
    assert.ok(close(Math.min(...ys), 1.85) && close(Math.max(...ys), 2.15))
    assert.equal(front, 20, 'one front face with five corners per rounded corner')
    // A rounded corner: nothing sits at the slab's square corner.
    for (let i = 0; i < part.positions.length; i += 3) {
      assert.ok(!(close(part.positions[i] ?? 0, 1.4) && close(part.positions[i + 1] ?? 0, 2.15)))
    }
  })

  void it('turns positions and normals together about the pivot, +z toward +x for a positive turn', () => {
    const part = turnY(box([2, 1, 1], [0, 0.5, 0]), Math.PI / 2, [0, 0, 0])
    let faceX = false
    for (let i = 0; i < part.normals.length; i += 3) {
      const n = [part.normals[i] ?? 0, part.normals[i + 1] ?? 0, part.normals[i + 2] ?? 0]
      assert.ok(close(Math.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0), 1))
      if (close(n[0] ?? 0, 1)) faceX = true
    }
    assert.ok(faceX)
    const xs: number[] = []
    const zs: number[] = []
    for (let i = 0; i < part.positions.length; i += 3) {
      xs.push(part.positions[i] ?? NaN)
      zs.push(part.positions[i + 2] ?? NaN)
    }
    assert.ok(close(Math.max(...xs), 0.5) && close(Math.max(...zs), 1), 'the long side now runs along z')
  })
})

void describe('the lettering', () => {
  void it('says the two lines, the yard sign in the shutters navy and the door in the wordmark colors', () => {
    assert.deepStrictEqual(LETTERING.map((row) => row.map((run) => run.text).join(' ')), ['Welcome to your', "Auntie's Tykes"])
    assert.deepStrictEqual(LETTERING[0]?.[0]?.color, PALETTE.shutter)
    assert.deepStrictEqual(LETTERING[1]?.map((run) => run.color), [PALETTE.wordPink, PALETTE.wordBlue])
    assert.equal(cssColor(PALETTE.wordPink), 'rgb(255, 19, 240)')
    assert.equal(cssColor(PALETTE.wordBlue), 'rgb(47, 125, 225)')
  })

  void it("stacks one row per face at that face's shape, the first on top of the flipped texture", () => {
    const { height, rows } = letterRows(1024, [4, 2.5])
    assert.equal(height, 256 + 410)
    assert.deepStrictEqual(rows.map((row) => [row.top, row.height]), [[0, 256], [256, 410]])
    const [top, bottom] = rows
    assert.ok(top !== undefined && bottom !== undefined)
    assert.ok(close(top.v0 + top.vHeight, 1), 'the first row ends at the top of the texture')
    assert.ok(close(bottom.v0, 0) && close(bottom.vHeight + top.vHeight, 1))
    assert.throws(() => letterRows(1024, [0]), RangeError)
  })
})

void describe('the yard sign: "Welcome to your"', () => {
  const board = yard.lettering?.board
  void it('has no open/closed sign any more', () => {
    assert.deepStrictEqual(tagged(TAG.sign), [])
    assert.equal(yard.decals?.sign, undefined)
    assert.equal(yard.anchors.sign, undefined)
  })

  void it('stands on the front lawn right by the sidewalk, clear of the walk and the driveway', () => {
    assert.ok(board !== undefined)
    const sidewalkEdge = L.sidewalkZ - 0.75
    const parts = tagged(TAG.board)
    assert.ok(parts.length > 0)
    for (const i of parts) {
      assert.ok(at(i, 2) < sidewalkEdge, 'not on the sidewalk')
      assert.ok(at(i, 0) < L.driveway.x - L.driveway.width / 2, 'not on the driveway')
    }
    const nearEnd = Math.max(...parts.map((i) => at(i, 2)))
    assert.ok(sidewalkEdge - nearEnd < 0.5, `its near end is right by the sidewalk: ${(sidewalkEdge - nearEnd).toFixed(2)} m`)
    // Clear of the stepping stones (radius 0.34) that curve from the drive to the step.
    for (let k = 0; k <= 10; k += 1) {
      const t = k / 10
      const stone = [6.55 + (L.door.x - 6.55) * t, 7.65 - 2.55 * t * t]
      for (const i of parts) assert.ok(Math.hypot(at(i, 0) - (stone[0] ?? 0), at(i, 2) - (stone[1] ?? 0)) > 0.45, `clear of stone ${k}`)
    }
    assert.ok(board.width >= 2.5 && board.center[1] - board.height / 2 >= 0.4, 'big, and up off the snow')
  })

  void it('faces the walk’s first view, and is on screen beside the text panel there', () => {
    assert.ok(board !== undefined)
    const eye = YARD_KEYFRAMES[0]?.eye
    assert.ok(eye !== undefined)
    assert.ok(close(board.turn, facingStart(L.yardSign.x, L.yardSign.z)))
    const toEye = [eye[0] - board.center[0], eye[2] - board.center[2]]
    const length = Math.hypot(toEye[0] ?? 0, toEye[1] ?? 0)
    const facing = [Math.sin(board.turn), Math.cos(board.turn)]
    assert.ok(((facing[0] ?? 0) * (toEye[0] ?? 0) + (facing[1] ?? 0) * (toEye[1] ?? 0)) / length > 0.999)
    // The landing's first frame on a desktop: the picture slid right 0.29 for the panel (left third).
    const camera = { ...(yard.cameraAt?.(0) ?? yard.camera), shiftX: 0.29, shiftY: 0 }
    const c = transformPoint(viewProjectionFor(camera, 1440 / 810), board.center)
    const x = (c[0] / c[3] + 1) / 2
    assert.ok(c[3] > 0 && x > 0.36 && x < 0.9, `on screen right of the panel: ${x}`)
  })

  void it('has its lettered face pointing the way the frame says', () => {
    assert.ok(board !== undefined)
    const facing = [Math.sin(board.turn), 0, Math.cos(board.turn)]
    const front = tagged(TAG.board).filter((i) => at(i, 3) * (facing[0] ?? 0) + at(i, 5) * (facing[2] ?? 0) > 0.99)
    assert.ok(front.length >= 4, 'one face of the board looks along the frame')
  })
})

void describe('the door sign: "Auntie\'s Tykes"', () => {
  void it('hangs on the door, inside its edges, in front of its face', () => {
    const face = yard.lettering?.doorSign
    assert.ok(face !== undefined)
    assert.equal(face.turn, 0)
    const parts = tagged(TAG.doorSign)
    assert.ok(parts.length > 0)
    for (const i of parts) {
      assert.ok(Math.abs(at(i, 0) - L.door.x) < L.door.width / 2, 'inside the door')
      assert.ok(at(i, 1) > 0.25 + 1.2 && at(i, 1) < 0.25 + L.door.height, 'in the door’s upper half')
      assert.ok(at(i, 2) > L.front + 0.15, 'in front of the door')
    }
    assert.ok(yard.door !== undefined)
  })
})
