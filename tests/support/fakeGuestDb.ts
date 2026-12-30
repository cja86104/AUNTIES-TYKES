/**
 * An in-memory stand-in for the few Supabase calls Ro's guest and daily-log
 * tools make. The
 * two functions behave like migrations 0032 and 0033 where these tests need
 * them to: version checks, and the log's expected-state check.
 */
type Row = Record<string, unknown>
interface Result {
  data: unknown
  error: { message: string } | null
}

const same = (a: unknown, b: unknown): boolean => {
  const norm = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(norm) : typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).sort().map(([k, x]) => [k, norm(x)])) : v
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b))
}

export class FakeGuestDb {
  tables: Record<string, Row[]> = { guest_days: [], guest_private: [], guest_logs: [], families: [], ai_audit_log: [], children: [], daily_logs: [] }
  removedFiles: string[] = []

  storage = {
    from: () => ({
      remove: (paths: string[]) => {
        this.removedFiles.push(...paths)
        return Promise.resolve({ data: [], error: null })
      },
    }),
  }

  row(table: string, key: string, value: string): Row {
    const found = this.tables[table]?.find((r) => r[key] === value)
    if (!found) throw new Error(`no ${table} row ${value}`)
    return found
  }

  addGuest(id: string, day: Row = {}, details: Row = {}): void {
    this.tables.guest_days?.push({
      id, name: 'Mia', date: '2026-12-29', check_in: '09:00:00', check_out: '15:00:00', note: '',
      visible_to_parents: false, audience_family_ids: null, shared_at: null, version: 1, ...day,
    })
    this.tables.guest_private?.push({
      guest_id: id, allergies: '', emergency_name: '', emergency_phone: '', private_note: '',
      incident: null, amount: null, paid_on: null, paid_method: '', ...details,
    })
  }

  setLog(id: string, log: Row): void {
    this.tables.guest_logs = [
      ...(this.tables.guest_logs ?? []).filter((r) => r.guest_id !== id),
      { guest_id: id, meals: '', naps: '', potty: '', mood: '', activities: [], notes: '', attachments: [], author: 'Auntie', created_at: 't', ...log },
    ]
  }

  from(table: string) {
    const filters: [string, unknown][] = []
    let write: (() => Row[]) | null = null
    const matching = (): Row[] => (this.tables[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v))
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => {
        filters.push([key, value])
        return query
      },
      insert: (row: Row) => {
        write = () => {
          this.tables[table]?.push(structuredClone(row))
          return [row]
        }
        return query
      },
      update: (patch: Row) => {
        write = () => matching().map((r) => Object.assign(r, structuredClone(patch)))
        return query
      },
      maybeSingle: () => Promise.resolve({ data: structuredClone(matching()[0] ?? null), error: null }),
      delete: () => {
        write = () => {
          const gone = matching()
          this.tables[table] = (this.tables[table] ?? []).filter((r) => !gone.includes(r))
          return gone
        }
        return query
      },
      then: (done: (result: Result) => unknown) =>
        Promise.resolve({ data: structuredClone(write ? write() : matching()), error: null }).then(done),
    }
    return query
  }

  rpc(name: string, args: Row): Promise<Result> {
    const refuse = (message: string) => Promise.resolve({ data: null, error: { message } })
    if (name === 'save_guest') {
      const guest = args.p_guest as Row
      const own = args.p_private as Row
      const day = this.tables.guest_days?.find((r) => r.id === args.p_id)
      if (args.p_expected_version === null ? day : day?.version !== args.p_expected_version) return refuse('guest_changed')
      const next = {
        name: guest.name, date: guest.date, check_in: `${String(guest.checkIn)}:00`,
        check_out: typeof guest.checkOut === 'string' ? `${guest.checkOut}:00` : null, note: guest.note,
        visible_to_parents: guest.visible, audience_family_ids: guest.audience,
      }
      const details = {
        allergies: own.allergies, emergency_name: own.emergencyName, emergency_phone: own.emergencyPhone,
        private_note: own.privateNote, amount: own.amount, paid_on: own.paidOn, paid_method: own.paidMethod,
      }
      if (day) {
        Object.assign(day, next, { version: Number(day.version) + 1 })
        Object.assign(this.row('guest_private', 'guest_id', String(args.p_id)), details)
      } else this.addGuest(String(args.p_id), next, details)
      return Promise.resolve({ data: 1, error: null })
    }
    const id = String(args.p_guest_id)
    const day = this.row('guest_days', 'id', id)
    const own = this.row('guest_private', 'guest_id', id)
    const file = this.tables.guest_logs?.find((r) => r.guest_id === id)
    const { log, incident, visible, audience } = args.p_expected as Row
    const onFile = file && Object.fromEntries(['meals', 'naps', 'potty', 'mood', 'activities', 'notes', 'attachments'].map((k) => [k, file[k]]))
    if (!same(onFile ?? null, log) || !same(own.incident, incident)) return refuse('guest_log_changed')
    if (day.visible_to_parents !== visible || !same(day.audience_family_ids, audience)) return refuse('guest_sharing_changed')
    this.tables.guest_logs = (this.tables.guest_logs ?? []).filter((r) => r.guest_id !== id)
    if (args.p_log !== null) this.setLog(id, args.p_log as Row)
    own.incident = args.p_incident
    return Promise.resolve({ data: null, error: null })
  }
}
