# Documents by Family Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can share a document with one family, several families, or all families, and change that choice after upload.

**Architecture:** One nullable `text[]` column on `public.documents` (`NULL` = every family). One pure module decides who sees what; the client scope, the badge counts, the table RLS and the storage RLS all follow it. Ro's document tool gains the same choice.

**Tech Stack:** Supabase Postgres + RLS, Vite/React/TS strict, zustand write-through store, Node test runner (pure modules only).

**Spec:** `docs/superpowers/specs/2026-11-21-documents-by-family-design.md`

## Global Constraints

- Additive, idempotent migration on live data; apply it **before** deploying the app code. Every existing document stays visible to every family it is visible to today.
- `src/lib/useFamilyScope.ts`, policy `shared_documents`, and storage policy `documents_parent_read` change together; `src/lib/unread.ts` uses the same predicate.
- `parent_upload_document` is recreated with one added line, `and audience_family_ids is null`, every other condition unchanged (same method as 0025).
- No `any`, no `as` casts to dodge types, no `eslint-disable`, no `@ts-ignore`. No new dependency.
- Anything new gets a notification; Ro keeps up; update `src/data/roGuide.ts` **and** move `RO_GUIDE_UPDATED_AT` to the time of the change (never future).
- `npm run lint`, `npm run typecheck`, `npm test` exit 0 after every task. `npm run build` may print only the two known zod Rollup warnings.
- Chris makes every commit and never wants a branch created. Each task ends with a **report-and-stop** step, not a `git commit`.
- Migration number: use the lowest unused number at build time (`ls supabase/migrations`; the latest today is `0026`, and two files already share `0025`, so do not copy that). Below it is written `<N>`.

## Review Focus

1. Family B's parent asks storage for the path of a document shared only with family A, directly and by guessing: refused (the storage policy, not just the list).
2. Owner picks "Choose families" and ticks none: the save is refused with a plain message; it never becomes "everyone".
3. A selected family is later deleted: the document fails closed (nobody extra sees it) and the picker/label count only families that still exist.
4. A family enrolled after the owner ticked every family by hand does not see the document, and the picker warned her.
5. A parent's own upload can never carry an audience, and an owner edit of audience on a document never changes `uploaded_by` or the document's hidden/shown state.

## File Structure

- Create `supabase/migrations/<N>_document_audience.sql` — column, check, three policies.
- Create `src/lib/documentAudience.ts` — pure predicate, normaliser, label, newness helpers. Import-free except type imports.
- Create `tests/documentAudience.test.ts`, `tests/documentAudienceMigration.test.ts`.
- Create `src/components/FamilyAudiencePicker.tsx` — the multi-select control.
- Modify `src/types.ts`, `src/lib/database.types.ts`, `src/lib/db.ts` — the two new fields.
- Modify `src/lib/useFamilyScope.ts`, `src/lib/unread.ts` — use the predicate / newness helper.
- Modify `src/store/useStore.ts` — `setDocumentAudience`, defaults in `addDocument`.
- Modify `src/pages/admin/AdminDocuments.tsx` — picker on upload, audience badge and edit on each row.
- Modify `api/_lib/ai/tools/reads.ts`, `api/_lib/ai/projection.ts`, `api/_lib/ai/tools/office.ts`, `api/_lib/ai/execute.ts`, `src/data/roGuide.ts`.
- Modify `.claude/ARCHITECTURE.md` — security-boundary note.

---

### Task 1: Migration, types and row mappers

**Files:**
- Create: `supabase/migrations/<N>_document_audience.sql`
- Modify: `src/types.ts` (`DocumentRecord`, ~L313), `src/lib/database.types.ts` (documents Row/Insert/Update, same way `pinned` was added), `src/lib/db.ts` (`toDocument` ~L207, `fromDocument` ~L478)
- Test: `tests/documentAudienceMigration.test.ts`

**Interfaces:**
- Produces: `DocumentRecord.audienceFamilyIds: string[] | null` and `DocumentRecord.audienceChangedAt: string | null` (ISO timestamptz string). Row columns `audience_family_ids text[] null`, `audience_changed_at timestamptz null`.

- [ ] **Step 1: Write the failing test** `tests/documentAudienceMigration.test.ts` (drift guard, since SQL cannot run in Node): read the newest `supabase/migrations/*_document_audience.sql` with `node:fs`; assert it contains `audience_family_ids`, `audience_changed_at`, `add column if not exists`, `drop policy if exists shared_documents`, `drop policy if exists documents_parent_read`, `drop policy if exists parent_upload_document`, `and audience_family_ids is null`, and `cardinality(audience_family_ids) > 0`; and that `shared_documents` and `documents_parent_read` each reference `audience_family_ids` in their own statement (split on `create policy`).
- [ ] **Step 2: Run** `npm test` — expect FAIL (file not found).
- [ ] **Step 3: Write the migration**, idempotent, header comment in the style of 0025 saying what and why. Contents: `alter table public.documents add column if not exists audience_family_ids text[], add column if not exists audience_changed_at timestamptz;` then a named check `documents_audience_nonempty_ck` (`audience_family_ids is null or cardinality(audience_family_ids) > 0`, dropped-if-exists first). Recreate `shared_documents` as `visible_to_parents and (audience_family_ids is null or public.current_family_id() = any(audience_family_ids)) or uploaded_by_id = auth.uid()` (keep the original precedence by parenthesising). Recreate `documents_parent_read` with the `exists` join gaining the same audience test on `d`. Recreate `parent_upload_document` exactly as in 0025 plus `and audience_family_ids is null`.
- [ ] **Step 4: Update types and mappers.** `toDocument` maps `audience_family_ids ?? null` → `audienceFamilyIds`, `audience_changed_at ?? null` → `audienceChangedAt`; `fromDocument` writes them back. `database.types.ts` gets the two nullable columns on Row, Insert, Update.
- [ ] **Step 5: Run** `npm run typecheck` — expect errors only where `DocumentRecord` objects are built (store `addDocument`, parent upload in `ParentDocuments.tsx`); note them for Task 4, then run the new test — expect PASS.
- [ ] **Step 6: Report and stop.** List files changed, command output. Chris applies the migration to Supabase before any app code ships.

---

### Task 2: The audience rules as one pure module

**Files:**
- Create: `src/lib/documentAudience.ts`
- Test: `tests/documentAudience.test.ts`

**Interfaces:**
- Produces (all pure):
  - `interface AudienceDoc { visibleToParents: boolean; audienceFamilyIds: readonly string[] | null; uploadedBy: string }`
  - `canFamilySeeDocument(doc: AudienceDoc, familyId: string, userName: string | undefined): boolean` — `(doc.visibleToParents && (doc.audienceFamilyIds === null || doc.audienceFamilyIds.includes(familyId))) || doc.uploadedBy === userName`
  - `documentsForFamily<T extends AudienceDoc>(docs: readonly T[], familyId: string, userName: string | undefined): T[]`
  - `type AudienceCheck = { ok: true; value: string[] | null } | { ok: false; reason: 'none-selected' }`
  - `normalizeAudience(mode: 'all' | 'some', selected: readonly string[], knownFamilyIds: readonly string[]): AudienceCheck` — `'all'` → `{ ok: true, value: null }`; `'some'` drops unknown ids, de-duplicates, keeps order; empty result → `{ ok: false, reason: 'none-selected' }`
  - `audienceGrantsNewAccess(before: readonly string[] | null, after: readonly string[] | null, knownFamilyIds: readonly string[]): boolean` — true when some known family is in the *after* set but not the *before* set (`null` means every known family)
  - `audienceLabel(audience: readonly string[] | null, names: ReadonlyMap<string, string>): string` — `'All families'`; one name; two names joined `, `; three or more `'3 families'`; ids not in `names` are ignored, and when none are known `'No families'`
  - `documentNewAt(doc: { uploadedAt: string; audienceChangedAt: string | null }): string` — the later of the two (ISO strings compare correctly, as `unread.ts` already relies on)

- [ ] **Step 1: Write the failing tests** in `tests/documentAudience.test.ts` (style of `tests/visits.test.ts`: `void describe`/`void it`, `assert/strict`, `.ts` import suffixes):
  - `canFamilySeeDocument`: shared + `null` audience → true for any family; shared + `['fam_a']` → true for `fam_a`, false for `fam_b`; not shared + `['fam_a']` → false for `fam_a`; not shared but `uploadedBy === userName` → true (a family's own upload); shared + audience, own upload by another family → false.
  - `normalizeAudience`: `('all', [], ['a','b'])` → `{ ok: true, value: null }`; `('some', ['b','x','b'], ['a','b'])` → `{ ok: true, value: ['b'] }`; `('some', [], ['a'])` → `{ ok: false, reason: 'none-selected' }`; `('some', ['x'], ['a'])` → none-selected.
  - `audienceGrantsNewAccess` with known `['a','b','c']`: `null→['a']` false; `['a']→null` true; `['a']→['a','b']` true; `['a','b']→['a']` false; `['a']→['b']` true; `['a']→['a']` false.
  - `audienceLabel`: `null` → `'All families'`; `['a']` with names → `'Garcia'`; two → `'Garcia, Nguyen'`; three → `'3 families'`; `['gone']` (id not in names) → `'No families'`.
  - `documentNewAt`: later of two; `null` changed-at → uploadedAt.
- [ ] **Step 2: Run** `npm test` — expect FAIL (module missing).
- [ ] **Step 3: Implement the module** exactly to the signatures above. No imports except `import type`.
- [ ] **Step 4: Run** `npm test && npm run lint && npm run typecheck` — expect exit 0.
- [ ] **Step 5: Report and stop.**

---

### Task 3: Use the rules in the family scope and the badge counts

**Files:**
- Modify: `src/lib/useFamilyScope.ts` (the `documents:` filter, ~L64), `src/lib/unread.ts` (`newDocuments` ~L79, the parent `mine` filter ~L243)
- Test: extend `tests/documentAudience.test.ts` only if a pure helper is added; the wiring is covered by the typecheck and Task 6's manual check.

**Interfaces:**
- Consumes: `documentsForFamily`, `documentNewAt` from Task 2.

- [ ] **Step 1:** In `useFamilyScope`, replace `.filter((d) => d.visibleToParents || d.uploadedBy === user?.name)` with `documentsForFamily(allDocuments, familyId, user?.name)` then the existing sort.
- [ ] **Step 2:** In `unread.ts`, replace the parent `mine` filter with `documentsForFamily(documents, familyId, user.name)`, and make `newDocuments` compare `documentNewAt(d)` (not `d.uploadedAt`) to `seenAt`. The owner-side call keeps passing every document.
- [ ] **Step 3:** Grep `visibleToParents` across `src/` and list every remaining parent-facing use (calendar uses its own field; ignore it). Any other parent-side document list must go through `documentsForFamily`; if one exists, change it and say so in the report.
- [ ] **Step 4: Run** `npm run lint && npm run typecheck && npm test` — expect exit 0.
- [ ] **Step 5: Report and stop.**

---

### Task 4: Store — set the audience, default it on new documents

**Files:**
- Modify: `src/store/useStore.ts` (`addDocument` ~L639, new action beside `toggleDocPinned`, interface ~L177–182)
- Modify: `src/pages/parent/ParentDocuments.tsx` only if the typecheck from Task 1 flags its `addDocument` call (a parent upload passes nothing and must get `audienceFamilyIds: null`).

**Interfaces:**
- Consumes: `audienceGrantsNewAccess` (Task 2); `persist.document(doc, authorId(s))` as the toggles already use it.
- Produces: `setDocumentAudience: (id: string, audience: string[] | null) => void`.

- [ ] **Step 1:** `addDocument` defaults gain `audienceFamilyIds: null, audienceChangedAt: null`; when the caller passes an audience, also set `audienceChangedAt: nowISO()`.
- [ ] **Step 2:** Add `setDocumentAudience` through `commit(updater, sync)` like `toggleDocPinned`: the updater sets `audienceFamilyIds`, and sets `audienceChangedAt = nowISO()` only when `audienceGrantsNewAccess(before, after, s.families.map((f) => f.id))`; `sync` upserts that one row. It must not touch `visibleToParents`, `uploadedBy` or `pinned`.
- [ ] **Step 3: Run** `npm run lint && npm run typecheck && npm test` — expect exit 0.
- [ ] **Step 4: Report and stop.** Include this observation, **not fixed here**: `persist.document` upserts the whole row and `fromDocument` writes `uploaded_by_id = <the editing admin>`, which the existing Share/Pin toggles already do to a family's own upload; audience edits inherit that, so do not offer the audience editor on a document a family uploaded (Task 5 enforces this).

---

### Task 5: The picker and the admin Documents page

**Files:**
- Create: `src/components/FamilyAudiencePicker.tsx`
- Modify: `src/pages/admin/AdminDocuments.tsx` (upload state ~L55–57, `addDocument` call ~L106, row badge ~L239, Share/Hide button ~L249)

**Interfaces:**
- Consumes: `normalizeAudience`, `audienceLabel` (Task 2); `setDocumentAudience`, `addDocument` (Task 4).
- Produces: `FamilyAudiencePicker` props — `families: readonly { id: string; name: string; enrolled: boolean }[]`, `mode: 'all' | 'some'`, `selected: readonly string[]`, `onChange: (next: { mode: 'all' | 'some'; selected: string[] }) => void`.

- [ ] **Step 1: Build the picker** with the console's existing form primitives (follow how `AdminMessages.tsx` builds its audience `Select` ~L924 and its confirm dialog ~L885). A `fieldset` with legend "Who can see it", two radios ("Every family" / "Choose families"); for "Choose families" a checkbox list in family-name order, enrolled families first with unenrolled ones labelled "(not enrolled)", a search box when there are more than 8 families, "Select all enrolled" and "Clear" buttons, a live count ("3 of 12 families"), and one helper line under the list: "Families who join later will not see this unless you choose Every family." Every control keyboard-reachable and labelled.
- [ ] **Step 2: Upload panel.** Show the picker only while the "share with parents" switch is on; keep its state across toggling the switch; on save call `normalizeAudience`; if `none-selected`, show an inline error and do not upload. Pass the normalised value to `addDocument`.
- [ ] **Step 3: Row display.** Where the row shows the green "Parents" badge, show `audienceLabel(...)` (e.g. "Garcia, Nguyen") with the same badge style; "Staff only" is unchanged. Add a "Who" button (shared documents the console uploaded only — not documents a family uploaded) that opens a dialog with the picker prefilled and a Save that calls `normalizeAudience` then `setDocumentAudience`, with a toast "Now shared with …".
- [ ] **Step 4: Delete confirm text** (~L431) keeps working: when the document is audience-limited it names who loses it ("Garcia and Nguyen will immediately lose it").
- [ ] **Step 5: Run** `npm run lint && npm run typecheck && npm test && npm run build` — expect exit 0, only the two known zod build warnings.
- [ ] **Step 6: Report and stop.**

---

### Task 6: Ro keeps up

**Files:**
- Modify: `api/_lib/ai/tools/reads.ts` (`DOCUMENT_COLUMNS` ~L74, `document_list` ~L987), `api/_lib/ai/projection.ts` (`DocumentBrief` ~L205), `api/_lib/ai/tools/office.ts` (`document_manage` ~L302), `api/_lib/ai/execute.ts` (`documentExecutor` ~L1064), `src/data/roGuide.ts` (the `documents` topic ~L312–324, `RO_GUIDE_UPDATED_AT` ~L18)

**Interfaces:**
- Consumes: `normalizeAudience`, `audienceGrantsNewAccess`, `audienceLabel` imported into `api/` the same way `api/_lib/ai/schedules.ts` imports `src/lib/schedule` (copy its import path style, L12–24).
- Produces: `DocumentBrief.audience: 'all' | { familyIds: string[]; familyNames: string[] }`; `document_manage` accepts optional `audience: 'all' | 'selected'` and `familyIds: string[]`.

- [ ] **Step 1:** Select `audience_family_ids` in `document_list` and add `audience` to each brief; resolve names from `families` in the same call so Ro can say who has it.
- [ ] **Step 2:** `document_manage` keeps its current visible/hidden behaviour when no audience is passed. With `audience: 'selected'` it requires non-empty `familyIds`, confirms every id exists in `families` (reject unknown ids with a plain error, do not drop them silently), and the proposal card gains a row "Who sees it". Ro must never guess a family: its description says to resolve names with `family_get`/`roster_list` first.
- [ ] **Step 3:** `documentExecutor` re-reads the row at execution, re-validates the ids against `families`, writes `audience_family_ids` (and `audience_changed_at = now` only when `audienceGrantsNewAccess` says someone gained access) in the same update as `visible_to_parents`, and returns a summary naming the families.
- [ ] **Step 4:** Update the `documents` topic in `src/data/roGuide.ts` ("Share a document with certain families …" with a sample phrase) and set `RO_GUIDE_UPDATED_AT` to the actual time of the change.
- [ ] **Step 5: Run** `npm run lint && npm run typecheck && npm test` — expect exit 0.
- [ ] **Step 6: Report and stop.**

---

### Task 7: Verify on the real stack and update the docs

**Files:**
- Modify: `.claude/ARCHITECTURE.md` (security-boundary section: documents now have an audience; the four places that mirror it)

- [ ] **Step 1: Run all gates** `npm run lint && npm run typecheck && npm test && npm run build` — expect exit 0; the only build warnings are the two known zod ones.
- [ ] **Step 2: Manual acceptance (Chris, on the real stack; there is no seeded data).** In the admin console create two test families, each with a parent login. Upload one document "Only A" to family A only and one "Everyone". Check: parent A sees both with "New"; parent B sees only "Everyone"; parent B pasting A's document storage path into a signed-URL request is refused; narrowing "Only A" to nobody is refused in the UI; widening it to A and B gives B a "New" badge; deleting family A's access leaves family B unaffected. Ask Ro "share Only A with the Garcia family only" and confirm the card names the family before the tap.
- [ ] **Step 3: Update `.claude/ARCHITECTURE.md`.**
- [ ] **Step 4: Report and stop** with: files changed, commands run and their results, and that the manual acceptance results are Chris's to record.
