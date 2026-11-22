/**
 * Drift guard for the document-audience migration. SQL cannot run in Node's
 * test runner, so this checks the file says what the app code assumes: the
 * column, its check, and that all three document policies were recreated with
 * the audience rule. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const DIR = new URL('../supabase/migrations/', import.meta.url)

function migrationSql(): string {
  const name = readdirSync(DIR)
    .filter((file) => file.endsWith('_document_audience.sql'))
    .sort()
    .at(-1)
  assert.ok(name, 'a *_document_audience.sql migration exists')
  return readFileSync(new URL(name, DIR), 'utf8')
}

/** The text of one `create policy <name> ...;` statement. */
function policyBody(sql: string, policy: string): string {
  const statements = sql.split(/create policy /i).slice(1)
  const found = statements.find((statement) => statement.startsWith(policy))
  assert.ok(found, `create policy ${policy} is present`)
  return found.split(';')[0] ?? ''
}

void describe('document audience migration', () => {
  void it('adds the two columns idempotently, and the non-empty check', () => {
    const sql = migrationSql()
    assert.match(sql, /add column if not exists audience_family_ids text\[\]/)
    assert.match(sql, /add column if not exists audience_changed_at timestamptz/)
    assert.match(sql, /cardinality\(audience_family_ids\) > 0/)
  })

  void it('drops and recreates all three policies', () => {
    const sql = migrationSql()
    assert.match(sql, /drop policy if exists shared_documents on public\.documents/)
    assert.match(sql, /drop policy if exists documents_parent_read on storage\.objects/)
    assert.match(sql, /drop policy if exists parent_upload_document on public\.documents/)
  })

  void it('applies the audience rule to the table read and the storage read', () => {
    const sql = migrationSql()
    assert.match(policyBody(sql, 'shared_documents'), /audience_family_ids/)
    assert.match(policyBody(sql, 'documents_parent_read'), /audience_family_ids/)
  })

  void it('stops a parent upload from carrying an audience', () => {
    assert.match(policyBody(migrationSql(), 'parent_upload_document'), /and audience_family_ids is null/)
  })
})
