import type { ReactNode } from 'react'
import DailyLogCard from './DailyLogCard'
import type { GuestDay, GuestLog, Incident } from '../types'

export interface GuestLogCardProps {
  guest: GuestDay
  /** Undefined when only an incident was written. */
  log: GuestLog | undefined
  /** Owner screens only. A family is never sent one, so the portal has none to pass. */
  incident?: Incident | null
  incidentFooter?: ReactNode
  index?: number
  actions?: ReactNode
  isNew?: boolean
}

/** A guest's log, drawn exactly like a child's daily report. */
export default function GuestLogCard({ guest, log, incident = null, ...rest }: GuestLogCardProps) {
  return (
    <DailyLogCard
      {...rest}
      name={guest.name}
      log={{
        id: guest.id,
        childId: '',
        date: guest.date,
        meals: log?.meals ?? '',
        naps: log?.naps ?? '',
        potty: log?.potty ?? '',
        mood: log?.mood ?? '',
        activities: log?.activities ?? [],
        notes: log?.notes ?? '',
        photos: [],
        attachments: log?.attachments ?? [],
        incident,
        author: log?.author ?? '',
        postedAt: log?.postedAt ?? '',
      }}
    />
  )
}
