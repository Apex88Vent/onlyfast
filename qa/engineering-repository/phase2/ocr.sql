begin;
set local role engineering_owner;
set local search_path = onlyfast_engineering, pg_catalog, pg_temp;
create table if not exists phase2_ocr (
  edition_id text,
  pdf_page integer,
  body text,
  words integer not null check (words >= 0),
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  quality text not null check (quality in ('no-text','sparse','needs-review')),
  engine text not null,
  search_doc tsvector generated always as (to_tsvector('english',coalesce(body,''))) stored,
  primary key (edition_id,pdf_page),
  foreign key (edition_id,pdf_page) references phase2_page_scan
);
create index if not exists phase2_ocr_fts on phase2_ocr using gin (search_doc);
alter table phase2_ocr enable row level security;
drop policy if exists editor_read on phase2_ocr;
create policy editor_read on phase2_ocr for select to engineering_editor using (true);
revoke all on phase2_ocr from public,anon,authenticated,service_role,engineering_reader;
grant select on phase2_ocr to engineering_editor;
commit;
