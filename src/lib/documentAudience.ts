/**
 * Who sees a shared document (migration 0027).
 *
 * A document shared with parents is visible to every family when its audience
 * is `null`, or only to the families listed. This one predicate is the client
 * side of the rule; the `shared_documents` policy and the storage policy
 * `documents_parent_read` are the database side and must say the same thing.
 * useFamilyScope and the nav badge counts both go through it, so the page and
 * the badge cannot disagree.
 *
 * Pure and import-free (type imports are erased), like src/lib/visits.ts, so
 * Node's test runner can load it directly.
 */

/** The fields the rule needs from a document. */
export interface AudienceDoc {
  visibleToParents: boolean
  /** `null` = every family; otherwise only these. Never an empty array. */
  audienceFamilyIds: readonly string[] | null
  uploadedBy: string
}

/**
 * Whether one family's parent can see a document: shared with that family, or
 * their own upload (the database's `uploaded_by_id = auth.uid()` arm).
 */
export function canFamilySeeDocument(doc: AudienceDoc, familyId: string, userName: string | undefined): boolean {
  const sharedWithFamily =
    doc.visibleToParents && (doc.audienceFamilyIds === null || doc.audienceFamilyIds.includes(familyId))
  return sharedWithFamily || doc.uploadedBy === userName
}

/** The documents a family can see, in the order given. */
export function documentsForFamily<T extends AudienceDoc>(
  docs: readonly T[],
  familyId: string,
  userName: string | undefined,
): T[] {
  return docs.filter((doc) => canFamilySeeDocument(doc, familyId, userName))
}

export type AudienceCheck = { ok: true; value: string[] | null } | { ok: false; reason: 'none-selected' }

/**
 * Turns the picker's choice into what is stored. "All" is `null`. A list drops
 * ids that are not real families and repeats, keeps the order, and must have
 * someone left: an empty list is refused, never quietly turned into "all".
 */
export function normalizeAudience(
  mode: 'all' | 'some',
  selected: readonly string[],
  knownFamilyIds: readonly string[],
): AudienceCheck {
  if (mode === 'all') return { ok: true, value: null }
  const known = new Set(knownFamilyIds)
  const kept: string[] = []
  for (const id of selected) {
    if (known.has(id) && !kept.includes(id)) kept.push(id)
  }
  return kept.length === 0 ? { ok: false, reason: 'none-selected' } : { ok: true, value: kept }
}

/**
 * Whether an edit gives any existing family access it did not have, which is
 * what earns the "New" cue. `null` means every known family; ids that no
 * longer belong to a family count for nothing.
 */
export function audienceGrantsNewAccess(
  before: readonly string[] | null,
  after: readonly string[] | null,
  knownFamilyIds: readonly string[],
): boolean {
  const had = (id: string) => before === null || before.includes(id)
  const has = (id: string) => after === null || after.includes(id)
  return knownFamilyIds.some((id) => has(id) && !had(id))
}

/** "All families", one name, two names, or "3 families"; only families that still exist count. */
export function audienceLabel(audience: readonly string[] | null, names: ReadonlyMap<string, string>): string {
  if (audience === null) return 'All families'
  const shown = audience.flatMap((id) => {
    const name = names.get(id)
    return name === undefined ? [] : [name]
  })
  if (shown.length === 0) return 'No families'
  return shown.length <= 2 ? shown.join(', ') : `${shown.length} families`
}

/** The moment a document last became news to someone: its upload, or the last edit that widened who sees it. */
export function documentNewAt(doc: { uploadedAt: string; audienceChangedAt: string | null }): string {
  return doc.audienceChangedAt !== null && doc.audienceChangedAt > doc.uploadedAt ? doc.audienceChangedAt : doc.uploadedAt
}
