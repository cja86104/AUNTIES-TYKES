import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown, NotebookPen, UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Avatar, Badge, Button, Card } from './ui'
import GuestLogCard from './GuestLogCard'
import { useStore } from '../store/useStore'
import { cx } from '../lib/helpers'
import { newGuests } from '../lib/guests'
import { formatClock } from '../lib/schedule'
import { useSectionSeen } from '../lib/unread'
import { formatDayLong } from '../lib/weeks'
import type { GuestDay } from '../types'

/** How many to list before "Show all". */
const SHOWN = 5

export interface ParentGuestsProps {
  /** The guests shared with this family (useFamilyScope), newest day first. */
  guests: readonly GuestDay[]
  /** The page's date range, yyyy-MM-dd or ''. */
  fromDate: string
  toDate: string
  /** The rest of the page, drawn between the "new" notice and the list. */
  children: ReactNode
}

/**
 * Drop-in guests the owner has shared with this family, on the parent's
 * Attendance page: a notice at the top while something is new, and the list at
 * the bottom. With nothing shared there is no sign the feature exists.
 */
export default function ParentGuests({ guests, fromDate, toDate, children }: ParentGuestsProps) {
  const { t, i18n } = useTranslation()
  const guestLogs = useStore((s) => s.guestLogs)
  const seen = useSectionSeen('guests')
  const [showAll, setShowAll] = useState(false)
  /** Logs opened by hand. Photos are fetched only once a log is open. */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const listRef = useRef<HTMLElement>(null)

  const isNew = (guest: GuestDay): boolean =>
    seen.isNew(guest.sharedAt ?? undefined) || seen.isNew(guestLogs.find((l) => l.guestId === guest.id)?.postedAt)
  const inRange = guests.filter((g) => (!fromDate || g.date >= fromDate) && (!toDate || g.date <= toDate))
  const fresh = inRange.filter(isNew)
  // Something new is never tucked behind "Show all".
  const shown = showAll ? inRange : inRange.filter((g, i) => i < SHOWN || isNew(g))

  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })

  return (
    <>
      {fresh.length > 0 && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-3 border-violet-200 bg-violet-50/70 p-4" role="status">
          <p className="flex items-center gap-2 text-sm font-semibold text-violet-900">
            <UserPlus size={16} /> {t('attendance.guestsNew', { count: fresh.length })}
          </p>
          <Button size="sm" variant="outline" onClick={() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            {t('attendance.guestsSee')} <ChevronDown size={14} />
          </Button>
        </Card>
      )}

      {children}

      {inRange.length > 0 && (
        <section ref={listRef} className="mt-8 scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
            <UserPlus size={18} className="text-[#3F8570]" /> {t('attendance.guestsTitle')}
          </h2>
          <p className="mt-1 text-sm text-slate-500">{t('attendance.guestsDesc')}</p>
          <ul className="mt-4 space-y-4">
            {shown.map((guest) => {
              const log = guestLogs.find((l) => l.guestId === guest.id)
              const isOpen = open.has(guest.id)
              return (
                <li key={guest.id}>
                  <Card className="p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <Avatar name={guest.name} size="md" />
                      <div className="min-w-[10rem] flex-1">
                        <p className="flex flex-wrap items-center gap-2 font-display text-sm font-bold text-slate-900">
                          {guest.name} {isNew(guest) && <Badge tone="violet">{t('common.new')}</Badge>}
                        </p>
                        <p className="text-xs text-slate-600">{formatDayLong(guest.date, i18n.language)}</p>
                        <p className="text-xs text-slate-600">
                          {formatClock(guest.checkIn, i18n.language)}
                          {guest.checkOut !== null && ` – ${formatClock(guest.checkOut, i18n.language)}`}
                        </p>
                        {guest.note && <p className="mt-1 text-sm text-slate-700">{guest.note}</p>}
                      </div>
                      {log && (
                        <Button size="sm" variant="outline" aria-expanded={isOpen} onClick={() => toggle(guest.id)}>
                          <NotebookPen size={14} /> {t(isOpen ? 'attendance.guestHideLog' : 'attendance.guestReadLog')}
                          <ChevronDown size={14} className={cx('transition', isOpen && 'rotate-180')} />
                        </Button>
                      )}
                    </div>
                  </Card>
                  {log && isOpen && (
                    <div className="mt-3">
                      <GuestLogCard guest={guest} log={log} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          {!showAll && shown.length < inRange.length && (
            <Button className="mt-4" size="sm" variant="ghost" onClick={() => setShowAll(true)}>
              {t('attendance.guestsShowAll', { count: inRange.length })}
            </Button>
          )}
        </section>
      )}
    </>
  )
}

/** Dashboard notice: guests this family has not seen yet. Opening Attendance clears it. */
export function useNewGuests(guests: readonly GuestDay[]): GuestDay[] {
  const guestLogs = useStore((s) => s.guestLogs)
  const seenAt = useStore((s) => s.sectionViews.guests)
  return newGuests(guests, guestLogs, seenAt)
}
