-- Shared local review store, installed only on a copy of the private Phase 2 database.
begin;
create schema onlyfast_phase3 authorization engineering_owner;
revoke all on schema onlyfast_phase3 from public,anon,authenticated,service_role,engineering_reader;
set local role engineering_owner;
set local search_path=onlyfast_phase3,pg_catalog,pg_temp;
create table run (
  id text primary key,
  created timestamptz not null default now(),
  provenance text not null,
  report jsonb,
  ready boolean not null default false
);
create table scenario (
  id text primary key,
  run_id text not null references run,
  ordinal integer not null,
  discipline text not null,
  race_class text not null,
  variant text not null,
  data jsonb not null,
  unique(run_id,ordinal)
);
create index scenario_selection on scenario(run_id,discipline,race_class,ordinal);
create table response (
  id uuid primary key default gen_random_uuid(),
  scenario_id text not null references scenario,
  arm text not null check(arm in ('A','B','C')),
  input_hash text not null,
  answer jsonb not null,
  formatted text,
  validation jsonb not null,
  metrics jsonb not null,
  unique(scenario_id,arm),
  unique(scenario_id,id)
);
create index failed_response on response(scenario_id) where (validation->>'pass')='false';
create table reviewer (
  id text primary key,
  display_name text not null,
  salt text not null,
  verifier text not null
);
create table assignment (
  reviewer_id text references reviewer,
  scenario_id text,
  slot integer check(slot between 1 and 3),
  response_id uuid not null,
  primary key(reviewer_id,scenario_id,slot),
  unique(reviewer_id,scenario_id,response_id),
  foreign key(scenario_id,response_id) references response(scenario_id,id)
);
create table review_event (
  id bigint generated always as identity primary key,
  reviewer_id text not null,
  scenario_id text not null,
  slot integer not null,
  verdict text not null check(verdict in ('correct','needs-edits','conditional','reject')),
  scores jsonb not null,
  score numeric,
  critical boolean not null,
  notes text not null,
  created timestamptz not null default now(),
  foreign key(reviewer_id,scenario_id,slot) references assignment
);
create index review_latest on review_event(reviewer_id,scenario_id,slot,id desc);
create view latest_review as
  select distinct on(reviewer_id,scenario_id,slot) *
  from review_event order by reviewer_id,scenario_id,slot,id desc;
create table correction (
  id bigint generated always as identity primary key,
  event_id bigint not null unique references review_event,
  reviewer_id text not null references reviewer,
  rationale text not null,
  proposed_guidance text not null,
  applicability jsonb not null,
  evidence jsonb not null,
  state text not null default 'pending-technical-review' check(state='pending-technical-review'),
  created timestamptz not null default now()
);
create table source (
  id uuid primary key default gen_random_uuid(),
  edition_id text not null,
  pdf_page integer not null,
  title text not null,
  author text,
  sha256 text not null,
  filename text not null,
  printed_page text,
  foreign key(edition_id,pdf_page) references onlyfast_engineering.page,
  unique(edition_id,pdf_page)
);
create table source_assignment (
  scenario_discipline text not null,
  race_class text,
  source_id uuid references source,
  unique nulls not distinct(scenario_discipline,race_class,source_id)
);
do $$
declare object record;
begin
  for object in select tablename from pg_tables where schemaname='onlyfast_phase3' loop
    execute format('alter table onlyfast_phase3.%I enable row level security',object.tablename);
  end loop;
end;
$$;
revoke all on all tables in schema onlyfast_phase3 from public,anon,authenticated,service_role,engineering_reader;
commit;
