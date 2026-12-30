/**
 * Saving a child's daily report, so that what she is told is always true and a
 * form left open can never wipe out something written meanwhile (Ro, another
 * tab). The counterpart of guestSave.ts; the caller supplies the reads and
 * writes, so the decisions can be tested without a database.
 */
import { failure, sameValue, type SaveOutcome } from './guestSave'
import type { DailyLog } from '../types'

export interface DailyLogIo {
  read: (id: string) => Promise<DailyLog | null>
  save: (log: DailyLog) => Promise<unknown>
}

/** What the form edits. The author and the time it was posted are not hers to change here. */
const written = (log: DailyLog) => ({
  childId: log.childId,
  date: log.date,
  meals: log.meals,
  naps: log.naps,
  potty: log.potty,
  mood: log.mood,
  activities: log.activities,
  notes: log.notes,
  attachments: log.attachments,
  incident: log.incident,
})

/**
 * `opened` is the report as it was when the form opened, or null for a new one.
 * A new report keeps one id for the life of its form, so trying again after a
 * lost answer replaces the first try instead of posting it twice.
 */
export async function saveDailyLogSafely(io: DailyLogIo, log: DailyLog, opened: DailyLog | null): Promise<SaveOutcome> {
  if (opened !== null) {
    let file: DailyLog | null
    try {
      file = await io.read(log.id)
    } catch (error) {
      // An earlier try from this form may have landed, so this is never "certain".
      return { ...failure(error), certain: false }
    }
    if (file === null) {
      return { ok: false, certain: true, why: 'other', message: 'That report was deleted while you were writing, so there is nothing to update.' }
    }
    // Exactly this is on file: an earlier try landed unannounced.
    if (sameValue(written(file), written(log))) return { ok: true }
    if (!sameValue(written(file), written(opened))) return { ok: false, certain: true, why: 'changed', message: '' }
  }
  try {
    await io.save(log)
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}
