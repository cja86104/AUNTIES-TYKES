import { Badge, type Tone } from './ui'
import { fmtDate, money } from '../lib/helpers'
import { guestPriceState, type GuestPriceState } from '../lib/guests'
import type { GuestPrivate } from '../types'

const TONES: Record<GuestPriceState, Tone> = { unpriced: 'neutral', free: 'neutral', unpaid: 'amber', paid: 'green' }

/** A guest's price at a glance. No price typed says so; it is never shown as $0. Owner screens only. */
export default function GuestPriceBadge({ details }: { details: GuestPrivate | undefined }) {
  const state = guestPriceState(details)
  const label =
    state === 'unpriced'
      ? 'No price yet'
      : state === 'free'
        ? 'No charge'
        : state === 'unpaid'
          ? `${money(details?.amount)} · not paid`
          : `${money(details?.amount)} · paid ${fmtDate(details?.paidOn, 'MMM d')}`
  return <Badge tone={TONES[state]}>{label}</Badge>
}
