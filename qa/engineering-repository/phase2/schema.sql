-- Add to a copy of the Phase 1 sandbox. No Supabase migration or endpoint.
begin;
set local role engineering_owner;
set local search_path = onlyfast_engineering, pg_catalog, pg_temp;

create table phase2_detail (
  principle_id text,
  rev integer,
  level smallint not null check (level between 1 and 6),
  evidence_class text not null check (evidence_class in ('DIRECT','INFERRED')),
  record_type text not null check (record_type in ('principle','diagnosis','procedure','adjustment','exclusion','calculation')),
  component text,
  effects jsonb not null check (jsonb_typeof(effects) = 'object'),
  incompatible jsonb not null check (jsonb_typeof(incompatible) = 'object'),
  units text[],
  complexity smallint check (complexity between 1 and 3),
  reversible boolean,
  family text not null,
  primary key (principle_id,rev),
  foreign key (principle_id,rev) references revision
);
create trigger freeze_phase2_detail before insert on phase2_detail
for each row execute function lock_reviewed_revision();
create index phase2_family on phase2_detail (family,level);

create table phase2_page_scan (
  edition_id text,
  pdf_page integer,
  disposition text not null check (disposition in ('no-text','metadata-only','review-leads','no-rule-hit')),
  topics text[] not null,
  signal_count integer not null check (signal_count >= 0),
  primary key (edition_id,pdf_page),
  foreign key (edition_id,pdf_page) references page
);
create table phase2_lead (
  edition_id text,
  pdf_page integer,
  start_offset integer check (start_offset >= 0),
  end_offset integer not null check (end_offset > start_offset),
  topics text[] not null,
  signals text[] not null,
  primary key (edition_id,pdf_page,start_offset),
  foreign key (edition_id,pdf_page) references phase2_page_scan
);
create index phase2_lead_subject on phase2_lead using gin (topics);
create table phase2_page_metadata (
  edition_id text,
  pdf_page integer,
  printed_label text,
  verification text not null check (verification = 'visual'),
  primary key (edition_id,pdf_page),
  foreign key (edition_id,pdf_page) references page
);

create table phase2_relation (
  id text primary key,
  kind text not null check (kind in ('independent-support','same-publisher','same-work','complement','conflict',
    'conditional','exception','configuration','historical-assumption','duplicate')),
  state text not null check (state in ('editorial','unresolved')),
  explanation text not null,
  check (kind <> 'conflict' or state = 'unresolved')
);
create table phase2_relation_member (
  relation_id text references phase2_relation,
  position integer check (position > 0),
  principle_id text references principle,
  edition_id text,
  pdf_page integer,
  locator text not null,
  primary key (relation_id,position),
  foreign key (edition_id,pdf_page) references page
);
create index phase2_related_principle on phase2_relation_member (principle_id);
create table phase2_supplement (
  id text primary key,
  edition_id text not null,
  pdf_page integer not null,
  principle_id text references principle,
  disposition text not null check (disposition in ('new','refinement','duplicate','support','hold')),
  validation text not null,
  editorial_note text not null,
  foreign key (edition_id,pdf_page) references page
);
create table phase2_scenario (
  id text primary key,
  context text not null,
  complaint text not null,
  expected text not null,
  forbidden text not null
);
create table phase2_calculation (
  id text primary key,
  specification jsonb not null,
  edition_id text not null,
  pdf_page integer not null,
  locator text not null,
  foreign key (edition_id,pdf_page) references page
);

do $$
declare item record;
begin
  for item in select tablename from pg_tables
    where schemaname='onlyfast_engineering' and tablename like 'phase2\_%' escape '\'
  loop
    execute format('alter table onlyfast_engineering.%I enable row level security',item.tablename);
    execute format('create policy editor_read on onlyfast_engineering.%I for select to engineering_editor using (true)',item.tablename);
    execute format('revoke all on onlyfast_engineering.%I from public,anon,authenticated,service_role,engineering_reader',item.tablename);
    execute format('grant select on onlyfast_engineering.%I to engineering_editor',item.tablename);
  end loop;
end;
$$;

-- Release only decision-linked metadata for already-approved retrieval results.
create function phase2_priority_metadata(p_ids text[],p_revs integer[])
returns table (principle_id text,rev integer,level smallint,evidence_class text,record_type text,
  incompatible jsonb,complexity smallint,reversible boolean,family text,independent_works bigint)
language sql stable security definer set search_path=pg_catalog,onlyfast_engineering,pg_temp as $$
  select a.principle_id,a.rev,d.level,d.evidence_class,d.record_type,d.incompatible,d.complexity,d.reversible,d.family,
    (select count(distinct ed.work_id) from verified_evidence e join edition ed on ed.id=e.edition_id
     where e.review_id=a.review_id)
  from unnest(p_ids[1:6],p_revs[1:6]) pair(principle_id,rev)
  join approved_revision a using (principle_id,rev)
  left join phase2_detail d using (principle_id,rev);
$$;
revoke all on function phase2_priority_metadata(text[],integer[]) from public,anon,authenticated,service_role;
grant execute on function phase2_priority_metadata(text[],integer[]) to engineering_reader;
commit;
