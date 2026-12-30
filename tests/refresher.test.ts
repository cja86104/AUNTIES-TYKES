/** Overlapping refreshes and writes never put old data back on screen. Run with `npm test`. */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createRefresher } from '../src/lib/refresher.ts'

/** Reads that finish when the test says so, each answering what the database held when it began. */
function setup() {
  const db = { value: 'old' }
  const shown: string[] = []
  const reads: { finish: () => void; fail: () => void }[] = []
  const refresher = createRefresher(
    () => {
      const held = db.value
      return new Promise<string>((resolve, reject) => {
        reads.push({ finish: () => { resolve(held) }, fail: () => { reject(new Error('offline')) } })
      })
    },
    (value) => shown.push(value),
  )
  return { db, shown, reads, refresher }
}
const settle = () => new Promise((resolve) => setImmediate(resolve))

void describe('createRefresher', () => {
  void it('a slow older read never replaces a newer one', async () => {
    const { db, shown, reads, refresher } = setup()
    const first = refresher.refresh()
    await settle()
    db.value = 'new'
    const second = refresher.refresh()
    await settle()
    reads[1]?.finish()
    await second
    reads[0]?.finish()
    await first
    assert.deepEqual(shown, ['new'])
  })
  void it('a newer read that fails does not block the older one', async () => {
    const { shown, reads, refresher } = setup()
    const first = refresher.refresh()
    const second = refresher.refresh()
    await settle()
    reads[1]?.fail()
    await assert.rejects(second)
    reads[0]?.finish()
    await first
    assert.deepEqual(shown, ['old'])
  })
  void it('a read that a write overlapped is taken again', async () => {
    const { db, shown, reads, refresher } = setup()
    const refresh = refresher.refresh()
    await settle()
    db.value = 'written'
    await refresher.track(Promise.resolve())
    reads[0]?.finish()
    await settle()
    assert.deepEqual(shown, [])
    reads[1]?.finish()
    await refresh
    assert.deepEqual(shown, ['written'])
  })
  void it('waits for a write already on its way', async () => {
    const { shown, reads, refresher } = setup()
    let land = (): void => undefined
    void refresher.track(new Promise<void>((resolve) => { land = resolve }))
    const refresh = refresher.refresh()
    await settle()
    assert.equal(reads.length, 0)
    land()
    await settle()
    reads[0]?.finish()
    await refresh
    assert.equal(shown.length, 1)
  })
  void it('a write putting the real data back does not wait for itself', async () => {
    const { shown, reads, refresher } = setup()
    const write = refresher.track((async () => {
      await settle()
      await refresher.refresh({ evenIfWriting: true })
    })())
    await settle()
    await settle()
    reads[0]?.finish()
    await write
    assert.deepEqual(shown, ['old'])
  })
  void it('constant writing cannot keep the screen from ever updating', async () => {
    const { shown, reads, refresher } = setup()
    const refresh = refresher.refresh()
    for (let i = 0; i < 3; i += 1) {
      await settle()
      await refresher.track(Promise.resolve())
      reads[i]?.finish()
    }
    await refresh
    assert.equal(shown.length, 1)
  })
  void it('a read still running at sign-out shows nothing to the next person', async () => {
    const { shown, reads, refresher } = setup()
    const refresh = refresher.refresh()
    await settle()
    refresher.forget()
    reads[0]?.finish()
    await refresh
    assert.deepEqual(shown, [])
  })
})
