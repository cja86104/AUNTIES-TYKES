# Documents by family — design

**Date:** 2026-11-21 · **Status:** awaiting Chris's review · **Plan:** `../plans/2026-11-21-documents-by-family.md`

## What the owner asked for

"She would like to add to the documents section a choice of selecting singular or multi families." Today a document is either staff-only or visible to **every** family. She wants to share one document with one family, or with several, or with all.

## Hard constraints

- Live data, additive migration only, idempotent. Every existing document keeps today's behaviour (`NULL` audience = every family).
- Security boundary changes in **three places together**: `src/lib/useFamilyScope.ts`, the `shared_documents` RLS policy, and the storage policy `documents_parent_read`. Changing one without the others opens a hole (CLAUDE.md). A fourth mirror, the badge count in `src/lib/unread.ts`, goes through the same pure predicate.
- A family's own uploads are unaffected, and a parent insert must never be able to set an audience.
- Owner rules: new things notify; Ro keeps up (`api/_lib/ai/tools/`); the Ro Guide and `RO_GUIDE_UPDATED_AT` move with any Ro tool change.
- No new dependency; strict TypeScript; zero suppressions; lint, typecheck, test exit 0.

## Decisions (calls I made, in the order they matter)

- **D1 — Editable after upload.** The owner can change who sees a document at any time, not only at upload. Chris did not answer this; it is the default because a wrong pick at upload is the common mistake. Removing it later is one button.
- **D2 — Array column, not a join table.** `documents.audience_family_ids text[]`, `NULL` = all families, never an empty array. One row holds one decision and RLS tests it with `= any(...)`, the same way `announcements` keeps its audience on its row. Cost: no foreign key, so a deleted family's id goes stale. That fails **closed** (nobody extra can see it), and the picker shows only families that exist.
- **D3 — An explicit list stays explicit.** If the owner ticks every family by hand, families enrolled later do **not** get the document; only "Every family" covers them. The picker says so in one line.
- **D4 — Newly granted families see it as New.** A new column `audience_changed_at` is stamped when an edit gives anyone new access, and the "New" pill and nav badge use the later of `uploaded_at` and `audience_changed_at`. Known edge, accepted: families who already saw it also see it as New again once (per-family stamps would need a join table).
- **D5 — Acknowledgements need nothing new.** A document that requires acknowledgement already nags only the families whose scope includes it.

## Non-goals

Announcements keep their one-family audience. No per-family acknowledgement tracking screen. No change to how pinning, categories or week grouping work. The world plan is untouched.

## Anti-goals (failure even if it "works")

A parent of family B can read, list or guess the storage path of a document shared only with family A. A save with zero families selected silently becomes "everyone". A family that already had a document loses the notification state of other documents.
