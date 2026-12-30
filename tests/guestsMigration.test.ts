/**
 * Drift guard for the guests migration (0032). SQL cannot run in Node's test
 * runner, so this checks the file keeps the promises that matter most: private
 * guest details never sit in a row a family can read, and nothing existing is
 * loosened. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const sql = readFileSync(new URL('../supabase/migrations/0032_guests.sql', import.meta.url), 'utf8')

/** The column list of one `create table`. */
function tableBody(table: string): string {
  const found = new RegExp(`create table if not exists public\\.${table} \\(([\\s\\S]*?)\\n\\);`).exec(sql)
  assert.ok(found, `${table} is created`)
  return found[1] ?? ''
}

/** The names of the policies created on one table. */
function policiesOn(table: string): string[] {
  return [...sql.matchAll(new RegExp(`create policy (\\w+) on public\\.${table}\\b`, 'g'))].map((m) => m[1] ?? '')
}

void describe('guests migration', () => {
  void it('turns row level security on for all four tables', () => {
    for (const table of ['guest_days', 'guest_logs', 'guest_private', 'guest_corrections']) {
      assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`))
    }
  })

  void it('gives families no policy on the owner-only tables', () => {
    assert.deepEqual(policiesOn('guest_private'), ['admin_all'])
    assert.deepEqual(policiesOn('guest_corrections'), ['admin_all'])
  })

  void it('keeps private fields out of the tables a family can read', () => {
    for (const table of ['guest_days', 'guest_logs']) {
      assert.doesNotMatch(tableBody(table), /^\s*(allergies|emergency\w*|private_note|incident|amount|paid\w*|reason)\s/m)
    }
  })

  void it('hides a guest from every family unless the owner shares it', () => {
    assert.match(tableBody('guest_days'), /visible_to_parents\s+boolean\s+not null default false/)
    assert.match(tableBody('guest_days'), /cardinality\(audience_family_ids\) > 0/)
  })

  void it('links a guest to no family and no child', () => {
    assert.doesNotMatch(tableBody('guest_days'), /references public\.(families|children)/)
  })

  void it('uses the one visibility rule for the entry, its log and its photos', () => {
    const uses = sql.match(/family_can_see\((g\.)?visible_to_parents, (g\.)?audience_family_ids\)/g) ?? []
    assert.equal(uses.length, 3)
  })

  void it('lets only the owner save, and refuses a stale save', () => {
    assert.equal((sql.match(/if public\.is_admin\(\) is not true then/g) ?? []).length, 2)
    assert.match(sql, /raise exception 'guest_changed'/)
  })

  void it('keeps every section_views value that was already allowed and adds guests', () => {
    const check = /section_views_section_check\s+check \(section in \(([^)]*)\)\)/.exec(sql)
    assert.ok(check, 'the section_views check is redefined')
    const values = (check[1] ?? '').split(',').map((value) => value.trim().replace(/'/g, ''))
    assert.deepEqual(values, [
      'documents',
      'messages',
      'daily_reports',
      'inquiries',
      'schedule_changes',
      'ro_guide',
      'attendance_corrections',
      'guests',
    ])
  })

  void it('broadcasts only the two shareable tables', () => {
    assert.match(sql, /foreach tbl in array array\['guest_days', 'guest_logs'\] loop/)
    assert.doesNotMatch(sql, /add table public\.guest_(private|corrections)/)
  })
})
