/**
 * Document audience rules. Run with `npm test`. `describe()` and `it()` return
 * promises the runner awaits itself; `void` marks each as deliberately not
 * awaited here.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  audienceGrantsNewAccess,
  audienceLabel,
  canFamilySeeDocument,
  documentNewAt,
  documentsForFamily,
  normalizeAudience,
} from '../src/lib/documentAudience.ts'

const doc = (visibleToParents: boolean, audienceFamilyIds: string[] | null, uploadedBy = 'Auntie Melissa') => ({
  visibleToParents,
  audienceFamilyIds,
  uploadedBy,
})

void describe('canFamilySeeDocument', () => {
  void it('shows a shared document with no audience to every family', () => {
    assert.equal(canFamilySeeDocument(doc(true, null), 'fam_a', 'Pat Garcia'), true)
    assert.equal(canFamilySeeDocument(doc(true, null), 'fam_b', 'Sam Nguyen'), true)
  })

  void it('limits a shared document to the families listed', () => {
    const limited = doc(true, ['fam_a'])
    assert.equal(canFamilySeeDocument(limited, 'fam_a', 'Pat Garcia'), true)
    assert.equal(canFamilySeeDocument(limited, 'fam_b', 'Sam Nguyen'), false)
  })

  void it('never shows a document that is not shared, even to a listed family', () => {
    assert.equal(canFamilySeeDocument(doc(false, ['fam_a']), 'fam_a', 'Pat Garcia'), false)
  })

  void it("always shows a family their own upload, and not someone else's", () => {
    assert.equal(canFamilySeeDocument(doc(false, null, 'Pat Garcia'), 'fam_a', 'Pat Garcia'), true)
    assert.equal(canFamilySeeDocument(doc(false, null, 'Pat Garcia'), 'fam_b', 'Sam Nguyen'), false)
  })

  void it("keeps another family's upload out of view when it is shared with different families only", () => {
    assert.equal(canFamilySeeDocument(doc(true, ['fam_a'], 'Pat Garcia'), 'fam_b', 'Sam Nguyen'), false)
  })
})

void describe('documentsForFamily', () => {
  void it('keeps the order and drops what the family cannot see', () => {
    const all = [
      { id: '1', ...doc(true, null) },
      { id: '2', ...doc(true, ['fam_b']) },
      { id: '3', ...doc(false, null) },
      { id: '4', ...doc(true, ['fam_a']) },
    ]
    assert.deepStrictEqual(documentsForFamily(all, 'fam_a', 'Pat Garcia').map((d) => d.id), ['1', '4'])
  })
})

void describe('normalizeAudience', () => {
  void it('turns "all" into a null audience', () => {
    assert.deepStrictEqual(normalizeAudience('all', [], ['a', 'b']), { ok: true, value: null })
  })

  void it('drops unknown ids and duplicates and keeps the order', () => {
    assert.deepStrictEqual(normalizeAudience('some', ['b', 'x', 'b', 'a'], ['a', 'b']), { ok: true, value: ['b', 'a'] })
  })

  void it('refuses a "some" choice with nobody left in it', () => {
    assert.deepStrictEqual(normalizeAudience('some', [], ['a']), { ok: false, reason: 'none-selected' })
    assert.deepStrictEqual(normalizeAudience('some', ['x'], ['a']), { ok: false, reason: 'none-selected' })
  })
})

void describe('audienceGrantsNewAccess', () => {
  const known = ['a', 'b', 'c']
  void it('is true only when some known family gains access', () => {
    assert.equal(audienceGrantsNewAccess(null, ['a'], known), false)
    assert.equal(audienceGrantsNewAccess(['a'], null, known), true)
    assert.equal(audienceGrantsNewAccess(['a'], ['a', 'b'], known), true)
    assert.equal(audienceGrantsNewAccess(['a', 'b'], ['a'], known), false)
    assert.equal(audienceGrantsNewAccess(['a'], ['b'], known), true)
    assert.equal(audienceGrantsNewAccess(['a'], ['a'], known), false)
    assert.equal(audienceGrantsNewAccess(null, null, known), false)
  })

  void it('ignores a family that no longer exists', () => {
    assert.equal(audienceGrantsNewAccess(['a'], ['a', 'gone'], known), false)
  })
})

void describe('audienceLabel', () => {
  const names = new Map([
    ['a', 'Garcia'],
    ['b', 'Nguyen'],
    ['c', 'Patel'],
  ])
  void it('names every family, never a count', () => {
    assert.equal(audienceLabel(null, names), 'All families')
    assert.equal(audienceLabel(['a'], names), 'Garcia')
    assert.equal(audienceLabel(['a', 'b'], names), 'Garcia, Nguyen')
    assert.equal(audienceLabel(['a', 'b', 'c'], names), 'Garcia, Nguyen, Patel')
  })

  void it('lists only families that still exist', () => {
    assert.equal(audienceLabel(['gone'], names), 'No families')
    assert.equal(audienceLabel(['a', 'gone'], names), 'Garcia')
  })
})

void describe('documentNewAt', () => {
  void it('is the later of the upload and the last audience change', () => {
    assert.equal(documentNewAt({ uploadedAt: '2026-11-01T10:00:00Z', audienceChangedAt: '2026-11-20T10:00:00Z' }), '2026-11-20T10:00:00Z')
    assert.equal(documentNewAt({ uploadedAt: '2026-11-21T10:00:00Z', audienceChangedAt: '2026-11-20T10:00:00Z' }), '2026-11-21T10:00:00Z')
    assert.equal(documentNewAt({ uploadedAt: '2026-11-01T10:00:00Z', audienceChangedAt: null }), '2026-11-01T10:00:00Z')
  })
})
