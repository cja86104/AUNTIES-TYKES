-- ============================================================================
-- 0027 — Choose which families see a document.
--
-- Until now a shared document was visible to every family. The owner now picks
-- who sees it: one family, several, or all.
--
--   documents.audience_family_ids   text[]       NULL = every family (what every
--                                                existing document keeps), else
--                                                only the listed families.
--                                                Never an empty array: an empty
--                                                list would mean "nobody", which
--                                                is what "Staff only" already is.
--   documents.audience_changed_at   timestamptz  Stamped when an edit gives a
--                                                family new access, so that
--                                                family sees the document as New.
--
-- There is no foreign key (an array cannot have one). A deleted family's id
-- simply stops matching anyone, so the document fails CLOSED, never open.
--
-- The rule is enforced in three places that must agree with src/lib/
-- documentAudience.ts and src/lib/useFamilyScope.ts:
--   1. shared_documents (the row a parent may read)
--   2. documents_parent_read (the file a parent may download)
--   3. parent_upload_document (a family's own upload may not set an audience)
-- Each is recreated below with every other condition unchanged.
--
-- Additive only, on live data: every existing document starts with a NULL
-- audience, so who sees what today does not change.
-- Idempotent: safe to run more than once.
-- APPLY THIS BEFORE deploying the app code that reads audience_family_ids.
-- ============================================================================

alter table public.documents
  add column if not exists audience_family_ids text[],
  add column if not exists audience_changed_at timestamptz;

alter table public.documents drop constraint if exists documents_audience_nonempty_ck;
alter table public.documents
  add constraint documents_audience_nonempty_ck
  check (audience_family_ids is null or cardinality(audience_family_ids) > 0);

-- ------------------------------ 1. the row ----------------------------------
-- Mirrors useFamilyScope: shared with this family, or uploaded by this user.

drop policy if exists shared_documents on public.documents;

create policy shared_documents on public.documents
  for select to authenticated
  using (
    (
      visible_to_parents
      and (
        audience_family_ids is null
        or public.current_family_id() = any (audience_family_ids)
      )
    )
    or uploaded_by_id = auth.uid()
  );

-- ------------------------------ 2. the file ---------------------------------
-- 0006's rule: a parent may read files under their own family's prefix, and
-- files attached to a document shared with them. The join now also requires
-- the audience, so a guessed object name for another family's document is
-- refused here, not just hidden from the list.

drop policy if exists documents_parent_read on storage.objects;

create policy documents_parent_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and (
      name like 'family/' || public.current_family_id() || '/%'
      or exists (
        select 1 from public.documents d
        where d.storage_path = storage.objects.name
          and d.visible_to_parents
          and (
            d.audience_family_ids is null
            or public.current_family_id() = any (d.audience_family_ids)
          )
      )
    )
  );

-- ------------------------- 3. a family's own upload -------------------------
-- 0025's policy, with one added line so a family cannot set an audience.

drop policy if exists parent_upload_document on public.documents;

create policy parent_upload_document on public.documents
  for insert to authenticated
  with check (
    uploaded_by_id = auth.uid()
    and not visible_to_parents
    and not requires_ack
    and not pinned
    and audience_family_ids is null
    and public.current_family_id() is not null
    and (
      storage_path is null
      or storage_path like 'family/' || public.current_family_id() || '/%'
    )
  );
