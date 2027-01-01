/**
 * yard.bin, the one file visitors download: it is up to date with the art it
 * is made from, reads back number for number, stays inside the approved size,
 * and a bad one is refused.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { assembleYard, bakeYard } from '../scripts/yardBake.ts'
import { decodeYard } from '../src/world/yardFile.ts'

const shipped = Uint8Array.from(readFileSync('src/world/yard.bin'))
const same = (a: ArrayBuffer | Uint8Array, b: ArrayBuffer | Uint8Array): boolean => {
  const [x, y] = [new Uint8Array(a), new Uint8Array(b)]
  return x.length === y.length && x.every((value, i) => value === y[i])
}
const plain = (): ArrayBuffer => Uint8Array.from(gunzipSync(shipped)).buffer

void describe('yard.bin', () => {
  void it('is up to date (if not: npm run yard:bake)', () => {
    assert.ok(same(bakeYard().plain, plain()))
  })

  void it('reads back as the very yard it was made from, to the last bit', () => {
    const { camera: _camera, cameraAt: _cameraAt, ...yard } = assembleYard().yard
    const read = decodeYard(plain())
    assert.ok(same(new Uint8Array(read.buffer.vertices.buffer), new Uint8Array(yard.buffer.vertices.buffer)))
    assert.deepStrictEqual(read, yard)
  })

  void it('stays inside the approved size: 300 kB and 60,000 vertices', () => {
    assert.ok(shipped.length <= 300_000, `${shipped.length} bytes`)
    assert.ok(decodeYard(plain()).buffer.vertexCount <= 60_000)
  })

  void it('is refused when it is not whole', () => {
    const changed = (change: (view: DataView) => void): ArrayBuffer => {
      const copy = plain()
      change(new DataView(copy))
      return copy
    }
    assert.throws(() => decodeYard(new ArrayBuffer(3)), /not a yard/)
    assert.throws(() => decodeYard(changed((v) => v.setUint8(0, 0))), /not a yard/)
    assert.throws(() => decodeYard(changed((v) => v.setUint32(4, 9, true))), /another version/)
    assert.throws(() => decodeYard(changed((v) => v.setUint32(8, 0xfffffff0, true))), /cut short/)
    assert.throws(() => decodeYard(plain().slice(0, -4)), /cut short/)
    const { buffer, lights } = decodeYard(plain())
    const triangles = plain().byteLength - (lights?.byteLength ?? 0) - buffer.indices.length * 2
    assert.throws(() => decodeYard(changed((v) => v.setUint8(triangles + buffer.indices.length, 127))), /past the last corner/)
  })
})

void describe('the art sources', () => {
  void it('never reach the site: only the baked file does', () => {
    const offenders = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .map((path) => path.replaceAll('\\', '/'))
      .filter((path) => /\.tsx?$/.test(path) && !path.startsWith('world/art/') && !path.startsWith('world/scenes/'))
      .filter((path) => /from '[^']*(?:\/art\/|scenes\/yard)|import\('[^']*(?:\/art\/|scenes\/yard)/.test(readFileSync(join('src', path), 'utf8')))
    assert.deepStrictEqual(offenders, [])
    assert.deepStrictEqual(readdirSync('public', { recursive: true, encoding: 'utf8' }).filter((path) => /\.bin$|\.blend/.test(path)), [])
  })
})
