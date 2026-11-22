import { useTranslation } from 'react-i18next'
import { Badge } from './ui'
import { fmtDate, fmtTime } from '../lib/helpers'
import { visitRangeText } from '../lib/correctionNotices'
import type { AttendanceCorrection, AttendanceStatus } from '../types'

export interface AttendanceCorrectionNotesProps {
  /** The corrections for one child's one day, newest first. Renders nothing when empty. */
  corrections: readonly AttendanceCorrection[]
  /** From useSectionSeen('attendance_corrections'). */
  isNew: (at: string | undefined) => boolean
}

/**
 * What the owner changed on a day, in the family's own language: a "Corrected"
 * pill (with "New" until they have looked), then one sentence per change, then
 * her reason word for word when she gave one.
 */
export default function AttendanceCorrectionNotes({ corrections, isNew }: AttendanceCorrectionNotesProps) {
  const { t } = useTranslation()
  if (corrections.length === 0) return null

  const range = (checkIn: string | null, checkOut: string | null) =>
    visitRangeText(checkIn, checkOut, fmtTime, t('attendance.correctionNoCheckOut'))
  const statusWord = (status: AttendanceStatus | null) =>
    status === null || status === 'expected' ? t('attendance.correctionNoRecord') : t(`status.${status}`)

  const sentence = (c: AttendanceCorrection): string => {
    switch (c.kind) {
      case 'time_changed':
        return t('attendance.correctionTimeChanged', { before: range(c.beforeIn, c.beforeOut), after: range(c.afterIn, c.afterOut) })
      case 'visit_added':
        return t('attendance.correctionVisitAdded', { after: range(c.afterIn, c.afterOut) })
      case 'visit_removed':
        return t('attendance.correctionVisitRemoved', { before: range(c.beforeIn, c.beforeOut) })
      case 'status_changed':
        return t('attendance.correctionDayChanged', { before: statusWord(c.beforeStatus), after: statusWord(c.afterStatus) })
    }
  }

  const anyNew = corrections.some((c) => isNew(c.correctedAt))

  return (
    <div className="mt-1.5 text-left">
      <span className="inline-flex items-center gap-1.5">
        <Badge tone="amber">{t('attendance.corrected')}</Badge>
        {anyNew && <Badge tone="violet">{t('common.new')}</Badge>}
      </span>
      <ul className="mt-1 space-y-1 text-xs text-slate-600">
        {corrections.map((c) => (
          <li key={c.id}>
            {sentence(c)}
            <span className="block text-slate-400">{t('attendance.correctedOn', { when: fmtDate(c.correctedAt, 'MMM d') })}</span>
            {c.reason && <span className="block italic">{t('attendance.correctionReason', { reason: c.reason })}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
