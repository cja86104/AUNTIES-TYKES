import { useId, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Button, Input } from './ui'

export interface AudienceFamily {
  id: string
  name: string
  /** At least one child currently enrolled. */
  enrolled: boolean
}

export interface AudienceChoice {
  mode: 'all' | 'some'
  selected: string[]
}

export interface FamilyAudiencePickerProps {
  families: readonly AudienceFamily[]
  mode: 'all' | 'some'
  selected: readonly string[]
  onChange: (next: AudienceChoice) => void
}

/** Past this many families the list gets a search box. */
const SEARCH_FROM = 8

/**
 * "Who can see it": every family, or a chosen few. The caller keeps the state
 * and validates it with `normalizeAudience` — an empty "chosen few" is refused
 * there, never quietly turned into "every family".
 */
export default function FamilyAudiencePicker({ families, mode, selected, onChange }: FamilyAudiencePickerProps) {
  const groupName = useId()
  const [filter, setFilter] = useState('')

  const ordered = useMemo(
    () =>
      [...families].sort((a, b) =>
        a.enrolled === b.enrolled ? a.name.localeCompare(b.name) : a.enrolled ? -1 : 1,
      ),
    [families],
  )
  const needle = filter.trim().toLowerCase()
  const shown = needle === '' ? ordered : ordered.filter((f) => f.name.toLowerCase().includes(needle))
  const chosen = new Set(selected)
  const chosenCount = families.filter((f) => chosen.has(f.id)).length

  const toggle = (id: string) => {
    const next = chosen.has(id) ? selected.filter((s) => s !== id) : [...selected, id]
    onChange({ mode: 'some', selected: next })
  }

  return (
    <fieldset className="space-y-3">
      <legend className="mb-1.5 text-sm font-semibold text-slate-700">Who can see it</legend>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', 'Every family'],
            ['some', 'Choose families'],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className="flex cursor-pointer items-center gap-2 rounded-2xl bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800"
          >
            <input
              type="radio"
              name={groupName}
              value={value}
              checked={mode === value}
              onChange={() => onChange({ mode: value, selected: [...selected] })}
              className="h-4 w-4 accent-[#3F8570]"
            />
            {label}
          </label>
        ))}
      </div>

      {mode === 'some' && (
        <div className="rounded-2xl border border-slate-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600" aria-live="polite">
              {chosenCount} of {families.length} {families.length === 1 ? 'family' : 'families'}
            </p>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  onChange({ mode: 'some', selected: families.filter((f) => f.enrolled).map((f) => f.id) })
                }
              >
                Select all enrolled
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ mode: 'some', selected: [] })}>
                Clear
              </Button>
            </div>
          </div>

          {families.length > SEARCH_FROM && (
            <div className="relative mt-2">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Find a family…"
                className="pl-9"
                aria-label="Find a family"
              />
            </div>
          )}

          <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
            {shown.map((family) => (
              <li key={family.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={chosen.has(family.id)}
                    onChange={() => toggle(family.id)}
                    className="h-5 w-5 shrink-0 rounded border-slate-300 accent-[#3F8570]"
                  />
                  <span className="text-sm text-slate-800">
                    {family.name}
                    {!family.enrolled && <span className="text-slate-400"> (not enrolled)</span>}
                  </span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="px-2 py-1.5 text-sm text-slate-500">No family matches that.</li>}
          </ul>
        </div>
      )}

      <p className="text-xs text-slate-500">
        {mode === 'all'
          ? 'Every family, including any that join later.'
          : 'Families who join later will not see this unless you choose Every family.'}
      </p>
    </fieldset>
  )
}
