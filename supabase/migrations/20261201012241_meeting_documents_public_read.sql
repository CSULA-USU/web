-- Public read access for Board of Directors documents.
--
-- RLS is enabled on meeting_documents with no policy at all, which denies `anon` everything. The
-- public pages (/board-of-directors and /board-of-directors/public-document-archives) read this
-- table from the browser with the publishable key, which runs as `anon`, so they need this policy.
--
-- Read-only and nothing more: every row is a public inspection document already linked from those
-- pages (current and archived alike). Inserts, updates and deletes stay denied to anon; the
-- backoffice writes through /api/bod/*, which checks the boardDocuments:edit:* policy and uses the
-- server-only secret key.
--
-- Applied 2026-12-01 (recorded as version 20261201012241). Safe to re-run.

drop policy if exists "Public can read meeting documents" on public.meeting_documents;
create policy "Public can read meeting documents"
  on public.meeting_documents
  for select
  to anon
  using (true);
