/**
 * Drift guard for the attendance-corrections migration. SQL cannot run in
 * Node's test runner, so this checks the file says what the app code assumes.
 * Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const DIR = new URL('../supabase/migrations/', import.meta.url)

function migrationSql(): string {
  const name = readdirSync(DIR)
    .filter((file) => file.endsWith('_attendance_corrections.sql'))
    .sort()
    .at(-1)
  assert.ok(name, 'an *_attendance_corrections.sql migration exists')
  return readFileSync(new URL(name, DIR), 'utf8')
}

void describe('attendance corrections migration', () => {
  void it('creates the table with row level security and the two policies', () => {
    const sql = migrationSql()
    assert.match(sql, /create table if not exists public\.attendance_corrections/)
    assert.match(sql, /alter table public\.attendance_corrections enable row level security/)
    assert.match(sql, /create policy admin_all on public\.attendance_corrections/)
    assert.match(sql, /create policy own_attendance_corrections on public\.attendance_corrections/)
    assert.match(sql, /c\.family_id = public\.current_family_id\(\)/)
  })

  void it('defines the validator and the atomic correction function, admin only', () => {
    const sql = migrationSql()
    assert.match(sql, /function public\.valid_visit_set\(/)
    assert.match(sql, /function public\.correct_attendance_day\(/)
    assert.match(sql, /public\.is_admin\(\)/)
    assert.match(sql, /attendance_day_changed/)
    assert.match(sql, /pg_advisory_xact_lock/)
  })

  void it('keeps every section_views value that was already allowed and adds the new one', () => {
    const sql = migrationSql()
    const check = /section_views_section_check\s+check \(section in \(([^)]*)\)\)/.exec(sql)
    assert.ok(check, 'the section_views check is redefined')
    const values = (check[1] ?? '').split(',').map((value) => value.trim().replace(/'/g, ''))
    for (const kept of ['documents', 'messages', 'daily_reports', 'inquiries', 'schedule_changes', 'ro_guide']) {
      assert.ok(values.includes(kept), `${kept} is still allowed`)
    }
    assert.ok(values.includes('attendance_corrections'))
  })

  void it('joins the realtime publication', () => {
    assert.match(migrationSql(), /alter publication supabase_realtime add table/)
  })

  void it('0031 takes the family read policy away and leaves admin_all alone', () => {
    const sql = readFileSync(new URL('0031_private_corrections.sql', DIR), 'utf8')
    assert.match(sql, /drop policy if exists own_attendance_corrections on public\.attendance_corrections;/)
    assert.doesNotMatch(sql, /create policy/)
    assert.doesNotMatch(sql, /admin_all/)
    assert.match(sql, /alter publication supabase_realtime drop table public\.attendance_corrections;/)
    assert.match(sql, /if exists \(/)
  })
})
