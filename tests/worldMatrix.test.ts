/**
 * Tykes World T2.1: matrices. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { withParallax } from '../src/world/camera.ts'
import { effectiveFov, lookAt, MAX_FOV, multiply, perspective, transformPoint, viewProjectionFor } from '../src/world/matrix.ts'

const close = (a: number, b: number, label: string, eps = 1e-5) => assert.ok(Math.abs(a - b) <= eps, `${label}: ${a} vs ${b}`)

void describe('perspective', () => {
  void it('maps the near plane to clip z -1 and the far plane to +1', () => {
    const p = perspective(60, 1.5, 0.5, 100)
    const near = transformPoint(p, [0, 0, -0.5])
    const far = transformPoint(p, [0, 0, -100])
    close(near[2] / near[3], -1, 'near')
    close(far[2] / far[3], 1, 'far', 1e-4)
  })

  void it('puts the edge of the field of view at clip x = ±1', () => {
    const p = perspective(90, 1, 1, 10)
    const edge = transformPoint(p, [5, 0, -5])
    close(edge[0] / edge[3], 1, 'x')
  })
})

void describe('lookAt', () => {
  void it('sends the eye to the origin and the target down -z', () => {
    const v = lookAt([3, 2, 5], [0, 1, 0])
    const eye = transformPoint(v, [3, 2, 5])
    close(eye[0], 0, 'x'); close(eye[1], 0, 'y'); close(eye[2], 0, 'z')
    const target = transformPoint(v, [0, 1, 0])
    close(target[0], 0, 'tx'); close(target[1], 0, 'ty')
    assert.ok(target[2] < 0, 'target is in front')
  })

  void it('keeps up as up', () => {
    const v = lookAt([0, 0, 5], [0, 0, 0])
    const above = transformPoint(v, [0, 1, 0])
    assert.ok(above[1] > 0)
  })
})

void describe('multiply and viewProjectionFor', () => {
  void it('multiplies by the identity unchanged', () => {
    const id = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
    const p = perspective(50, 2, 0.1, 50)
    assert.deepStrictEqual(multiply(p, id), p)
    assert.deepStrictEqual(multiply(id, p), p)
  })

  void it('projects the camera target to the middle of the screen', () => {
    const vp = viewProjectionFor({ eye: [4, 3, 8], target: [0, 1, 0], fov: 45 }, 16 / 9)
    const c = transformPoint(vp, [0, 1, 0])
    close(c[0] / c[3], 0, 'x'); close(c[1] / c[3], 0, 'y')
  })
})

void describe('withParallax', () => {
  void it('moves the eye a little, never the target', () => {
    const cam = { eye: [0, 2, 10], target: [0, 1, 0], fov: 40 } as const
    const moved = withParallax(cam, 1, 0, 0.5)
    assert.deepStrictEqual(moved.target, cam.target)
    close(moved.eye[0], 0.5, 'x'); close(moved.eye[1], 2, 'y')
    assert.deepStrictEqual(withParallax(cam, 0, 0, 0.5).eye, cam.eye)
  })
})

void describe('lens shift', () => {
  void it('moves the target across the screen without turning the camera', () => {
    const camera = { eye: [4, 3, 8], target: [0, 1, 0], fov: 45 } as const
    const shifted = transformPoint(viewProjectionFor({ ...camera, shiftX: 0.4, shiftY: -0.2 }, 1.5), [0, 1, 0])
    close(shifted[0] / shifted[3], 0.4, 'x'); close(shifted[1] / shifted[3], -0.2, 'y')
  })
})

void describe('effectiveFov (a phone held upright)', () => {
  const camera = { eye: [0, 0, 5] as const, target: [0, 0, 0] as const, fov: 48 }
  void it('leaves the view alone without fitAspect, or at or above it', () => {
    assert.equal(effectiveFov(camera, 0.5), 48)
    assert.equal(effectiveFov({ ...camera, fitAspect: 1 }, 1), 48)
    assert.equal(effectiveFov({ ...camera, fitAspect: 1 }, 1.8), 48)
  })

  void it('widens a narrow view to keep the side-to-side reach of fitAspect, up to MAX_FOV', () => {
    const fov = effectiveFov({ ...camera, fitAspect: 1 }, 0.8)
    const reach = (v: number, aspect: number) => Math.tan((v * Math.PI) / 360) * aspect
    assert.ok(Math.abs(reach(fov, 0.8) - reach(48, 1)) < 1e-9)
    assert.equal(effectiveFov({ ...camera, fitAspect: 1 }, 0.3), MAX_FOV)
  })
})
