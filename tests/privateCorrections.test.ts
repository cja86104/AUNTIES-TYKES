/**
 * The owner's attendance corrections are private (owner request, 2026-12-17):
 * families only ever see the corrected times, never that a time was changed.
 * Source guards, so a parent-facing correction notice cannot quietly return.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const read = (path: string): string => readFileSync(join(root, path), 'utf8')

const PARENT_PAGES = ['src/pages/parent/ParentAttendance.tsx', 'src/pages/parent/ParentChildDetail.tsx']

void describe('attendance corrections are private to the owner', () => {
  for (const page of PARENT_PAGES) {
    void it(`${page} shows no correction notices`, () => {
      const src = read(page)
      assert.doesNotMatch(src, /attendanceCorrections|correctionsFor|AttendanceCorrectionNotes|attendance_corrections/)
    })
  }

  void it('the parent-facing correction component is gone', () => {
    assert.equal(existsSync(join(root, 'src/components/AttendanceCorrectionNotes.tsx')), false)
  })

  void it('a parent nav badge never counts corrections', () => {
    assert.doesNotMatch(read('src/lib/unread.ts'), /attendanceCorrections|newAttendanceCorrections/)
  })

  void it('no locale still carries the parent correction sentences', () => {
    for (const lang of ['en', 'es', 'vi']) {
      assert.doesNotMatch(read(`src/i18n/locales/${lang}.json`), /"corrected"|"correctedOn"|"correction(TimeChanged|VisitAdded|VisitRemoved|DayChanged|Reason|NoRecord|NoCheckOut)"/)
    }
  })

  void it('neither the owner editor nor Ro says the family is told', () => {
    for (const file of ['src/components/AttendanceDayEditor.tsx', 'src/pages/admin/AdminAttendance.tsx', 'api/_lib/ai/tools/records.ts', 'api/_lib/ai/execute.ts', 'src/data/roGuide.ts', 'src/store/useStore.ts', 'src/lib/attendanceEdit.ts', 'src/lib/unread.ts']) {
      assert.doesNotMatch(read(file), /family will be told|family will see the correction|family is told|shown to that child's family|family is not notified|reason they will read|family is shown every correction|shown to the family|family can see the change|parents are told|parent only: days on which/i, file)
    }
  })
})
