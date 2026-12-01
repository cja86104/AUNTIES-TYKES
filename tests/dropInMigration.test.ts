/**
 * Drift guard for the enrollment-type migrations (0029, 0030). SQL cannot run
 * in Node's test runner, so this checks the files say what the app assumes.
 * Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const DIR = new URL('../supabase/migrations/', import.meta.url)

function migration(suffix: string): string {
  const name = readdirSync(DIR).find((file) => file.endsWith(suffix))
  assert.ok(name, `a *${suffix} migration exists`)
  return readFileSync(new URL(name, DIR), 'utf8')
}

void describe('enrollment type statuses migration', () => {
  void it('adds drop_in and before_after to child_status, idempotently', () => {
    const sql = migration('_enrollment_type_statuses.sql')
    assert.match(sql, /add value if not exists 'before_after'/)
    assert.match(sql, /add value if not exists 'drop_in'/)
  })
})

void describe('drop-in pricing migration', () => {
  void it('adds the price and billed columns, idempotently', () => {
    const sql = migration('_drop_in_pricing.sql')
    assert.match(sql, /add column if not exists drop_in_amount numeric\(10,2\)/)
    assert.match(sql, /add column if not exists billed_invoice_id text/)
    assert.match(sql, /references public\.invoices\(id\) on delete set null/)
    assert.match(sql, /drop_in_amount is null or drop_in_amount >= 0/)
  })

  void it('marks billed days from invoice line items in the same transaction', () => {
    const sql = migration('_drop_in_pricing.sql')
    assert.match(sql, /drop trigger if exists invoices_mark_drop_ins_billed on public\.invoices/)
    assert.match(sql, /create trigger invoices_mark_drop_ins_billed\s+after insert on public\.invoices/)
    assert.match(sql, /'changeId'/)
  })

  void it('guards a billed day against edits and removal', () => {
    const sql = migration('_drop_in_pricing.sql')
    assert.match(sql, /drop trigger if exists child_schedule_changes_billed_guard on public\.child_schedule_changes/)
    assert.match(sql, /create trigger child_schedule_changes_billed_guard\s+before update or delete on public\.child_schedule_changes/)
    assert.match(sql, /That drop-in day is already on an invoice/)
  })
})
