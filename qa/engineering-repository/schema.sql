-- Install only in an empty, isolated PostgreSQL instance. This is not a migration.
begin;
create role engineering_reader nologin;
create role engineering_editor nologin;
create role engineering_reviewer nologin;
create role engineering_owner nologin;
create schema onlyfast_engineering authorization engineering_owner;
set local role engineering_owner;
revoke all on schema onlyfast_engineering from public, anon, authenticated, service_role;
set local search_path = onlyfast_engineering, pg_catalog;
alter default privileges revoke execute on functions from public;

create table work (
  id text primary key,
  title text not null check (length(title) between 1 and 300),
  publisher text,
  publication_year integer check (publication_year between 1000 and 9999)
);
create table contributor (
  id text primary key,
  name text not null
);
create table work_contributor (
  work_id text references work,
  contributor_id text references contributor,
  credit_order integer not null check (credit_order > 0),
  primary key (work_id, contributor_id),
  unique (work_id, credit_order)
);
create table edition (
  id text primary key,
  work_id text not null references work,
  label text,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  page_count integer not null check (page_count > 0),
  source_domain text not null check (source_domain in ('real','rc','simulation','unknown')),
  integrity_note text,
  duplicate_of text references edition,
  text_fingerprint text,
  unique (id, page_count),
  unique (sha256)
);
create index edition_work on edition (work_id);
create index edition_text_fingerprint on edition (text_fingerprint) where text_fingerprint is not null;
create table upload (
  edition_id text references edition,
  filename text not null,
  storage_key text,
  imported_at timestamptz not null default now(),
  primary key (edition_id, filename)
);
create table page (
  edition_id text,
  page_count integer not null,
  pdf_page integer check (pdf_page between 1 and page_count),
  printed_label text,
  extraction text not null check (extraction in ('text','ocr','missing','suspect')),
  body text,
  search_doc tsvector generated always as (to_tsvector('english', coalesce(body,''))) stored,
  primary key (edition_id, pdf_page),
  foreign key (edition_id, page_count) references edition (id, page_count),
  check ((extraction = 'missing') = (body is null))
);
create index page_fts on page using gin (search_doc);
create table source_issue (
  edition_id text references edition,
  issue text,
  details text not null,
  primary key (edition_id, issue)
);
create table topic (
  id text primary key,
  label text not null,
  parent_id text references topic
);
create table extraction_candidate (
  edition_id text,
  pdf_page integer,
  topic_id text references topic,
  detector text not null,
  primary key (edition_id, pdf_page, topic_id, detector),
  foreign key (edition_id, pdf_page) references page
);
create index candidate_topic on extraction_candidate (topic_id, edition_id, pdf_page);
create table racing_class (
  discipline text,
  id text,
  domain text not null check (domain in ('real','rc','simulation')),
  primary key (discipline, id, domain)
);
create table manufacturer (id text primary key, name text not null);
create table chassis_model (
  manufacturer_id text references manufacturer,
  id text,
  name text not null,
  primary key (manufacturer_id, id)
);
create table principle (id text primary key);
create table revision_identity (
  principle_id text references principle,
  rev integer check (rev > 0),
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  primary key (principle_id,rev)
);
create table revision (
  principle_id text references principle,
  rev integer check (rev > 0),
  topic_id text not null references topic,
  classification text not null check (classification in
    ('universal','discipline','class','manufacturer','chassis_model','component','driver_technique','simulation')),
  domain text not null check (domain in ('real','rc','simulation')),
  basis text not null check (length(basis) between 1 and 800),
  mechanism text check (length(mechanism) <= 800),
  expected_effect text check (length(expected_effect) <= 500),
  tradeoffs text not null check (length(tradeoffs) between 1 and 500),
  evidence_quality text not null check (evidence_quality in ('unrated','technical_reference','measured','controlled')),
  confidence integer check (confidence between 1 and 5),
  action text not null check (action in ('observe','increase','decrease','change')),
  adjustment text,
  disrupts text[] not null default '{}',
  search_doc tsvector generated always as
    (to_tsvector('english', topic_id || ' ' || basis || ' ' || coalesce(mechanism,'') || ' ' || coalesce(expected_effect,''))) stored,
  primary key (principle_id, rev),
  unique (principle_id, rev, domain, classification),
  check (action = 'observe' or nullif(adjustment,'') is not null),
  check (classification <> 'simulation' or domain = 'simulation'),
  check (disrupts <@ array['entry','mid','exit'])
);
create index revision_fts on revision using gin (search_doc);
create table applicability (
  id bigint generated always as identity primary key,
  principle_id text not null,
  rev integer not null,
  domain text not null,
  classification text not null,
  discipline text,
  race_class text,
  manufacturer_id text references manufacturer,
  model_id text,
  phase text check (phase in ('entry','mid','exit')),
  symptom text check (symptom in ('tight','loose','instability','bottoming','braking','traction','other')),
  surface text,
  track_condition text,
  required_facts jsonb not null default '{}' check (jsonb_typeof(required_facts) = 'object'),
  foreign key (principle_id, rev, domain, classification) references revision (principle_id, rev, domain, classification),
  foreign key (discipline, race_class, domain) references racing_class (discipline, id, domain),
  foreign key (manufacturer_id, model_id) references chassis_model,
  check (race_class is null or discipline is not null),
  check (model_id is null or (manufacturer_id is not null and race_class is not null)),
  check (classification <> 'discipline' or discipline is not null),
  check (classification <> 'class' or race_class is not null),
  check (classification <> 'manufacturer' or manufacturer_id is not null),
  check (classification <> 'chassis_model' or model_id is not null),
  check (classification <> 'component' or required_facts <> '{}'::jsonb)
);
create index applicability_lookup on applicability (domain, discipline, race_class, phase, symptom);
create index applicability_revision on applicability (principle_id, rev);
create table evidence (
  principle_id text,
  rev integer,
  edition_id text,
  pdf_page integer,
  anchor_found boolean,
  locator text,
  primary key (principle_id, rev, edition_id, pdf_page),
  foreign key (principle_id, rev) references revision,
  foreign key (edition_id, pdf_page) references page
);
create index evidence_page on evidence (edition_id, pdf_page);

-- Enroll a dedicated authenticated database login per reviewer in the sandbox.
-- Uses session_user so SET ROLE alone cannot impersonate an enrolled reviewer.
create table reviewer (login name primary key, subject uuid not null unique);
create table review (
  id bigint generated always as identity primary key,
  principle_id text not null,
  rev integer not null,
  decision text not null check (decision in ('approved','rejected','withdrawn')),
  actor uuid not null,
  rationale text not null,
  at timestamptz not null default now(),
  foreign key (principle_id, rev) references revision,
  unique (id, principle_id, rev)
);
create index review_revision on review (principle_id, rev desc, id desc);
create table verified_evidence (
  review_id bigint,
  principle_id text,
  rev integer,
  edition_id text,
  pdf_page integer,
  inspected_sha256 text not null,
  citation jsonb not null,
  primary key (review_id, edition_id, pdf_page),
  foreign key (review_id, principle_id, rev) references review (id, principle_id, rev),
  foreign key (principle_id, rev, edition_id, pdf_page) references evidence
);
create table conflict (
  id bigint generated always as identity primary key,
  left_id text references principle not null,
  right_id text references principle not null,
  details text not null,
  check (left_id < right_id),
  unique (left_id, right_id)
);
create index conflict_right on conflict (right_id);
create table conflict_review (
  id bigint generated always as identity primary key,
  conflict_id bigint not null references conflict,
  winner text references principle,
  winner_rev integer,
  actor uuid not null,
  rationale text not null,
  at timestamptz not null default now(),
  foreign key (winner, winner_rev) references revision match full,
  check (length(trim(rationale)) > 0)
);
create index conflict_review_latest on conflict_review (conflict_id, id desc);

create function lock_reviewed_revision() returns trigger language plpgsql security definer
set search_path = pg_catalog, onlyfast_engineering, pg_temp as $$
begin
  perform 1 from principle where id = new.principle_id for update;
  if exists (select from review where principle_id = new.principle_id and rev = new.rev) then
    raise exception 'Reviewed scope and evidence are frozen. Add a revision.';
  end if;
  return new;
end;
$$;
create trigger freeze_scope before insert on applicability for each row execute function lock_reviewed_revision();
create trigger freeze_evidence before insert on evidence for each row execute function lock_reviewed_revision();

create function record_review(p_id text, p_rev integer, p_decision text, p_rationale text, p_inspected jsonb)
returns bigint language plpgsql security definer set search_path = pg_catalog, onlyfast_engineering, pg_temp as $$
declare
  actor_id uuid := (select subject from reviewer where login = session_user);
  previous text;
  review_id bigint;
begin
  if actor_id is null or nullif(trim(p_rationale),'') is null or length(p_rationale) > 2000 then
    raise exception 'Authenticated technical reviewer and rationale required';
  end if;
  perform 1 from principle where id = p_id for update;
  select decision into previous from review where principle_id = p_id and rev = p_rev order by id desc limit 1;
  if (p_decision = 'withdrawn' and previous is distinct from 'approved')
     or (p_decision in ('approved','rejected') and previous is not null) then
    raise exception 'Invalid review transition';
  end if;
  if p_decision = 'approved' and (
    not exists (select from revision where principle_id = p_id and rev = p_rev
      and confidence is not null and evidence_quality <> 'unrated' and mechanism is not null and expected_effect is not null)
    or not exists (select from applicability where principle_id = p_id and rev = p_rev)
    or not exists (select from evidence where principle_id = p_id and rev = p_rev)
    or p_inspected is null or jsonb_typeof(p_inspected) <> 'object'
    or exists (
      select from evidence e join edition d on d.id = e.edition_id
      join revision r on (r.principle_id,r.rev) = (e.principle_id,e.rev)
      where e.principle_id = p_id and e.rev = p_rev and (
        d.source_domain <> r.domain or
        (p_inspected ->> (e.edition_id || ':' || e.pdf_page)) is distinct from d.sha256
      )
    )
  ) then raise exception 'Review requires matching source domain, complete engineering fields, and inspected PDF hashes';
  end if;
  insert into review (principle_id, rev, decision, actor, rationale)
    values (p_id, p_rev, p_decision, actor_id, p_rationale) returning id into review_id;
  if p_decision = 'approved' then
    insert into verified_evidence
    select review_id, e.principle_id, e.rev, e.edition_id, e.pdf_page, d.sha256,
      jsonb_build_object('title',w.title,'publisher',w.publisher,'year',w.publication_year,
        'edition',d.label,'pdfPage',e.pdf_page,
        'authors',coalesce((select jsonb_agg(a.name order by wc.credit_order)
          from work_contributor wc join contributor a on a.id=wc.contributor_id where wc.work_id=w.id),'[]'::jsonb))
    from evidence e join edition d on d.id=e.edition_id join work w on w.id=d.work_id
    where e.principle_id = p_id and e.rev = p_rev;
  end if;
  return review_id;
end;
$$;

create function resolve_conflict(p_conflict bigint, p_winner text, p_rev integer, p_rationale text)
returns void language plpgsql security definer set search_path = pg_catalog, onlyfast_engineering, pg_temp as $$
declare
  actor_id uuid := (select subject from reviewer where login = session_user);
begin
  if actor_id is null or not exists (
    select from conflict where id = p_conflict and (p_winner is null or p_winner in (left_id, right_id))
  ) then raise exception 'Authenticated reviewer and a conflict member required';
  end if;
  if p_winner is not null and 'approved' is distinct from (
    select decision from review where principle_id = p_winner and rev = p_rev order by id desc limit 1
  ) then raise exception 'Conflict winner must have technical approval';
  end if;
  insert into conflict_review (conflict_id,winner,winner_rev,actor,rationale)
    values (p_conflict,p_winner,p_rev,actor_id,p_rationale);
end;
$$;

create view approved_revision as
select latest.id as review_id, r.*
from (
  select distinct on (principle_id) id, principle_id, rev, decision
  from review where decision in ('approved','withdrawn') order by principle_id, rev desc, id desc
) latest join revision r using (principle_id, rev)
where latest.decision = 'approved' and not exists (
  select from conflict c left join lateral (
    select winner, winner_rev from conflict_review where conflict_id = c.id order by id desc limit 1
  ) resolution on true
  where r.principle_id in (c.left_id,c.right_id)
    and (resolution.winner,resolution.winner_rev) is distinct from (r.principle_id,r.rev)
);

create function retrieve(
  p_domain text, p_discipline text, p_class text, p_manufacturer text, p_model text,
  p_phase text, p_symptom text, p_surface text, p_condition text, p_facts jsonb,
  p_adjustments text[], p_protected text[], p_search text
) returns table (id text, rev integer, topic text, classification text, basis text, mechanism text,
  expected_effect text, tradeoffs text, action text, adjustment text, disrupts text[], citations jsonb)
language sql stable security definer set search_path = pg_catalog, onlyfast_engineering, pg_temp as $$
  with keyword as (select websearch_to_tsquery('english',left(coalesce(p_search,''),240)) as query),
  matched as (
    select distinct on (r.principle_id) r.*,
      (case when s.model_id is not null then 12 when s.manufacturer_id is not null then 9
            when s.race_class is not null then 6 when s.discipline is not null then 3 else 0 end)
        + (s.symptom is not null)::int + (s.phase is not null)::int
        + (s.surface is not null)::int + (s.track_condition is not null)::int
        + (s.required_facts <> '{}'::jsonb)::int as specificity,
      ts_rank(r.search_doc, k.query) as relevance,
      case r.evidence_quality when 'controlled' then 3 when 'measured' then 2 else 1 end as quality
    from approved_revision r join applicability s using (principle_id,rev) cross join keyword k
    where r.domain = p_domain and exists (
      select from racing_class where (discipline,id,domain) = (p_discipline,p_class,p_domain)
    )
      and (s.discipline is null or s.discipline = p_discipline)
      and (s.race_class is null or s.race_class = p_class)
      and (s.manufacturer_id is null or s.manufacturer_id = p_manufacturer)
      and (s.model_id is null or s.model_id = p_model)
      and (s.phase is null or s.phase = p_phase)
      and (s.symptom = p_symptom or (s.symptom is null and r.search_doc @@ k.query))
      and (s.surface is null or s.surface = p_surface)
      and (s.track_condition is null or s.track_condition = p_condition)
      and s.required_facts <@ coalesce(p_facts,'{}'::jsonb)
      and (r.adjustment is null or r.adjustment = any(p_adjustments))
      and not (r.disrupts && p_protected)
    order by r.principle_id, specificity desc, relevance desc
  )
  select r.principle_id, r.rev, r.topic_id, r.classification, r.basis, r.mechanism, r.expected_effect,
    r.tradeoffs, r.action, r.adjustment, r.disrupts,
    (select jsonb_agg(e.citation order by e.edition_id,e.pdf_page) from verified_evidence e where e.review_id=r.review_id)
  from matched r
  order by coalesce((p_facts ? 'earlierSymptom') and r.topic_id = 'sequence',false) desc,
    r.specificity desc, r.relevance desc, r.confidence desc, r.quality desc, r.principle_id
  limit 6;
$$;

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'onlyfast_engineering' loop
    execute format('alter table onlyfast_engineering.%I enable row level security',t.tablename);
    execute format('create policy editor_read on onlyfast_engineering.%I for select to engineering_editor using (true)',t.tablename);
  end loop;
end;
$$;
revoke all on all tables in schema onlyfast_engineering from public, anon, authenticated, service_role;
revoke all on all functions in schema onlyfast_engineering from public, anon, authenticated, service_role;
grant usage on schema onlyfast_engineering to engineering_reader, engineering_editor, engineering_reviewer;
grant select on all tables in schema onlyfast_engineering to engineering_editor;
grant execute on function record_review(text,integer,text,text,jsonb), resolve_conflict(bigint,text,integer,text)
  to engineering_reviewer;
grant execute on function retrieve(text,text,text,text,text,text,text,text,text,jsonb,text[],text[],text)
  to engineering_reader;
commit;
