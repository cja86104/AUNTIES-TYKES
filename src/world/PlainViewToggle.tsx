import { Mountain, Square } from 'lucide-react'
import type { Side } from './types.ts'
import { setPlainView, usePlainToggle, useWorldMode } from './useWorldMode.ts'

/**
 * The "Plain view" switch (Tykes World T3.4). Shown only where the world can
 * run and only when it is on for this visit or the side is approved, so an
 * unapproved world is never advertised. One tap and the page is exactly as
 * it was before the world, for the rest of the visit.
 */
export default function PlainViewToggle({ side, labels }: { side: Side; labels: { plain: string; world: string; hint: string } }) {
  const visible = usePlainToggle(side)
  const on = useWorldMode(side)
  if (!visible) return null
  return (
    <button
      type="button"
      onClick={() => setPlainView(on)}
      title={labels.hint}
      aria-pressed={!on}
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 transition hover:bg-slate-50 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      {on ? <Square size={12} aria-hidden="true" /> : <Mountain size={12} aria-hidden="true" />}
      {on ? labels.plain : labels.world}
    </button>
  )
}
