-- Production counterpart of the existing setup archive and class-selection policies.
begin;
set local lock_timeout='5s';
select onlyfast_private.assert_billing2027_production();

create function onlyfast_private.setup_policies_2027_enabled()
returns boolean language sql stable security definer set search_path='' as $$
  select onlyfast_private.billing2027_release_started()
    and onlyfast_private.billing2027_feature_enabled('entitlement_enforcement');
$$;
revoke all on function onlyfast_private.setup_policies_2027_enabled() from public,anon,authenticated;

create table onlyfast_private.setup_archives (
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_kind text not null check (entity_kind in ('base','weekend')),
  entity_id uuid not null,
  archived_at timestamptz,
  primary key(user_id,entity_kind,entity_id)
);
create index setup_archives_active_lookup on onlyfast_private.setup_archives(user_id,entity_id) where archived_at is not null;
alter table onlyfast_private.setup_archives enable row level security;
revoke all on onlyfast_private.setup_archives from public,anon,authenticated;

create table onlyfast_private.setup_archive_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_kind text not null check (entity_kind in ('base','weekend')),
  entity_id uuid not null,
  action text not null check(action in ('archive','restore')),
  occurred_at timestamptz not null default now()
);
alter table onlyfast_private.setup_archive_events enable row level security;
revoke all on onlyfast_private.setup_archive_events from public,anon,authenticated;

create function onlyfast_private.setup_archived_at(p_user_id uuid,p_setup_id uuid)
returns timestamptz language sql stable security definer set search_path='' as $$
  select a.archived_at from public.race_setups r
  join onlyfast_private.setup_archives a on a.user_id=r.user_id
    and a.entity_kind=case when r.race_weekend_id is null then 'base' else 'weekend' end
    and a.entity_id=coalesce(r.race_weekend_id,r.id)
  where r.user_id=p_user_id and r.id=p_setup_id;
$$;
revoke all on function onlyfast_private.setup_archived_at(uuid,uuid) from public,anon,authenticated;

create function onlyfast_private.set_setup_archive(p_setup_id uuid,p_archive boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid:=auth.uid(); v_row public.race_setups%rowtype;
  v_kind text; v_id uuid; v_previous timestamptz; v_next timestamptz; v_tier text;
begin
  if v_uid is null or not onlyfast_private.setup_policies_2027_enabled() then raise exception 'ARCHIVE_AUTH_REQUIRED' using errcode='42501'; end if;
  if p_archive is null then raise exception 'ARCHIVE_ACTION_REQUIRED' using errcode='22023'; end if;
  -- Identical to setup creation's lock. Quota counts and archive transitions
  -- serialize even when no subscription or archive metadata row exists yet.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text,0));
  select * into v_row from public.race_setups where id=p_setup_id and user_id=v_uid;
  if not found or not public.onlyfast_small_oval_class_allowed(v_row.race_class) then raise exception 'ARCHIVE_SETUP_OWNER_REQUIRED' using errcode='42501'; end if;
  v_tier:=onlyfast_private.release_2027_membership(v_uid);
  if v_tier not in ('sportsman','pro','factory','team','admin') then
    raise exception 'ARCHIVE_PAID_SUBSCRIPTION_REQUIRED' using errcode='42501';
  end if;
  if not p_archive and v_tier not in ('pro','factory','team','admin') then
    raise exception 'ARCHIVE_RESTORE_REQUIRES_PRO_OR_FACTORY' using errcode='42501';
  end if;
  if not p_archive and not public.onlyfast_can_save_setup_class(v_uid,v_row.race_class) then
    raise exception 'ARCHIVE_RESTORE_REQUIRES_ACTIVE_CLASS' using errcode='42501';
  end if;
  v_kind:=case when v_row.race_weekend_id is null then 'base' else 'weekend' end;
  v_id:=coalesce(v_row.race_weekend_id,v_row.id);
  select archived_at into v_previous from onlyfast_private.setup_archives
    where user_id=v_uid and entity_kind=v_kind and entity_id=v_id;
  -- Repeated submission returns the confirmed state without another audit event.
  if p_archive and v_previous is not null or not p_archive and v_previous is null then
    return jsonb_build_object('archived_at',v_previous,'entity_id',v_id,'entity_kind',v_kind,'changed',false);
  end if;
  v_next:=case when p_archive then now() else null end;
  insert into onlyfast_private.setup_archives(user_id,entity_kind,entity_id,archived_at)
    values(v_uid,v_kind,v_id,v_next)
    on conflict(user_id,entity_kind,entity_id) do update set archived_at=excluded.archived_at;
  insert into onlyfast_private.setup_archive_events(user_id,entity_kind,entity_id,action)
    values(v_uid,v_kind,v_id,case when p_archive then 'archive' else 'restore' end);
  return jsonb_build_object('archived_at',v_next,'entity_id',v_id,'entity_kind',v_kind,'changed',true);
end;
$$;
revoke all on function onlyfast_private.set_setup_archive(uuid,boolean) from public,anon;
grant execute on function onlyfast_private.set_setup_archive(uuid,boolean) to authenticated;

create function public.set_onlyfast_setup_archive(p_setup_id uuid,p_archive boolean)
returns jsonb language sql security invoker set search_path='' as $$
  select onlyfast_private.set_setup_archive(p_setup_id,p_archive);
$$;
revoke all on function public.set_onlyfast_setup_archive(uuid,boolean) from public,anon;
grant execute on function public.set_onlyfast_setup_archive(uuid,boolean) to authenticated;

-- Retain the most recent Factory enrollment so expiration needs no provider write.
-- The projection stores the selection watermark independently of the subscription.
create function onlyfast_private.observe_factory_2027()
returns trigger language plpgsql security definer set search_path='' as $$
declare seen_at timestamptz;
begin
  if tg_table_name='billing2027_provider_state' then
    if new.status in ('active','trialing','grace') and new.expires_at>onlyfast_private.billing2027_now()
      and exists(select 1 from onlyfast_private.billing2027_products p where p.id=new.registry_id and p.tier='factory' and p.enabled) then
      seen_at:=new.started_at;
    end if;
  elsif (new.stripe_plan in ('team','teams') and new.stripe_status in ('active','trialing')
      or new.subscription_source='stripe' and new.plan in ('team','teams') and new.status in ('active','trialing')) then
    if tg_op='INSERT' or not coalesce(old.stripe_plan in ('team','teams') and old.stripe_status in ('active','trialing')
      or old.subscription_source='stripe' and old.plan in ('team','teams') and old.status in ('active','trialing'),false) then
      seen_at:=onlyfast_private.billing2027_now();
    end if;
  end if;
  if seen_at is not null then
    insert into onlyfast_private.billing2027_projection(user_id,factory_seen_at) values(new.user_id,seen_at)
    on conflict(user_id) do update set factory_seen_at=excluded.factory_seen_at,updated_at=now()
      where billing2027_projection.factory_seen_at is null or billing2027_projection.factory_seen_at<excluded.factory_seen_at;
  end if;
  return new;
end;
$$;
revoke all on function onlyfast_private.observe_factory_2027() from public,anon,authenticated;
create trigger onlyfast_2027_factory_native after insert or update of registry_id,status,expires_at,started_at
  on onlyfast_private.billing2027_provider_state for each row execute function onlyfast_private.observe_factory_2027();
create trigger onlyfast_2027_factory_stripe after insert or update of plan,status,stripe_plan,stripe_status,subscription_source
  on public.user_subscriptions for each row execute function onlyfast_private.observe_factory_2027();

insert into onlyfast_private.billing2027_projection(user_id,factory_seen_at)
select s.user_id,max(s.started_at) from onlyfast_private.billing2027_provider_state s
join onlyfast_private.billing2027_products p on p.id=s.registry_id
where p.tier='factory' and p.enabled
group by s.user_id on conflict(user_id) do update set factory_seen_at=excluded.factory_seen_at
where billing2027_projection.factory_seen_at is null or billing2027_projection.factory_seen_at<excluded.factory_seen_at;

create function onlyfast_private.needs_release_class(p_uid uuid,p_tier text)
returns boolean language sql stable set search_path='' as $$
  select p_tier in ('sportsman','pro') and exists(select 1 from onlyfast_private.billing2027_projection p
    where p.user_id=p_uid and p.factory_seen_at is not null
      and (p.class_selected_at is null or p.class_selected_at<p.factory_seen_at));
$$;
revoke all on function onlyfast_private.needs_release_class(uuid,text) from public,anon,authenticated;

create or replace function public.onlyfast_can_access_setup_class(p_user_id uuid,p_race_class text)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(p_user_id=auth.uid() and (onlyfast_private.setup_policies_2027_enabled() or
    public.onlyfast_has_unlimited_classes(p_user_id) or nullif(trim(p_race_class),'') is null
    or lower(trim(p_race_class))=lower(trim(coalesce(public.onlyfast_active_race_class(p_user_id),'')))),false);
$$;

create or replace function public.onlyfast_can_save_setup_class(p_user_id uuid,p_race_class text)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(p_user_id=auth.uid() and
    (not onlyfast_private.setup_policies_2027_enabled() or
      (onlyfast_private.release_2027_membership(p_user_id)<>'unsubscribed'
      and not onlyfast_private.needs_release_class(p_user_id,onlyfast_private.release_2027_membership(p_user_id))))
    and (public.onlyfast_has_unlimited_classes(p_user_id) or
      (nullif(trim(p_race_class),'') is not null and
      lower(trim(p_race_class))=lower(trim(coalesce(public.onlyfast_active_race_class(p_user_id),''))))),false);
$$;

create function onlyfast_private.choose_release_class(p_class text)
returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); chosen text; tier text;
begin
  if uid is null or not onlyfast_private.setup_policies_2027_enabled() then
    raise exception 'CLASS_PAID_ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  tier:=onlyfast_private.release_2027_membership(uid);
  if not onlyfast_private.needs_release_class(uid,tier) then
    raise exception 'DOWNGRADE_SELECTION_NOT_REQUIRED' using errcode='42501';
  end if;
  chosen:=public.onlyfast_canonical_race_class(p_class);
  if chosen is null or not public.onlyfast_small_oval_class_allowed(chosen) then
    raise exception 'CLASS_INVALID' using errcode='22023';
  end if;
  insert into public.user_subscriptions(user_id,active_race_class,active_racing_discipline)
    values(uid,chosen,public.onlyfast_race_discipline(chosen))
    on conflict(user_id) do update set active_race_class=excluded.active_race_class,
      active_racing_discipline=excluded.active_racing_discipline;
  update onlyfast_private.billing2027_projection set class_selected_at=onlyfast_private.billing2027_now(),
    updated_at=now() where user_id=uid;
  return chosen;
end;
$$;
create function public.choose_onlyfast_2027_class(p_class text)
returns text language sql security invoker set search_path='' as $$
  select onlyfast_private.choose_release_class(p_class);
$$;
revoke all on function onlyfast_private.choose_release_class(text),public.choose_onlyfast_2027_class(text) from public,anon;
grant execute on function onlyfast_private.choose_release_class(text),public.choose_onlyfast_2027_class(text) to authenticated;

create function onlyfast_private.active_setup_counts(p_uid uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'base',count(*) filter(where race_weekend_id is null),
    'regular',count(distinct race_weekend_id) filter(where race_weekend_id is not null))
  from public.race_setups r where r.user_id=p_uid
    and onlyfast_private.setup_archived_at(p_uid,r.id) is null;
$$;
revoke all on function onlyfast_private.active_setup_counts(uuid) from public,anon,authenticated;

create function onlyfast_private.setup_access_for_owner(p_uid uuid,p_setup_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.race_setups%rowtype; t text; a timestamptz; clock timestamptz;
  counts jsonb; reason text;
begin
  select * into r from public.race_setups where id=p_setup_id and user_id=p_uid;
  if not found or not public.onlyfast_small_oval_class_allowed(r.race_class) then return null; end if;
  t:=onlyfast_private.release_2027_membership(r.user_id);
  a:=onlyfast_private.setup_archived_at(r.user_id,r.id);
  select created_at into clock from onlyfast_private.setup_weekends where id=r.race_weekend_id and user_id=r.user_id;
  clock:=coalesce(clock,r.created_at);
  counts:=onlyfast_private.active_setup_counts(r.user_id);
  reason:=case
    when a is not null and t not in ('pro','factory','team','admin') then 'archived'
    when a is not null then 'archived_restore_required'
    when t='unsubscribed' then 'unsubscribed'
    when not public.onlyfast_can_save_setup_class(r.user_id,r.race_class) then 'class_read_only'
    when t='sportsman' and ((r.race_weekend_id is null and (counts->>'base')::int>2)
      or (r.race_weekend_id is not null and (counts->>'regular')::int>5)) then 'over_quota'
    when t='sportsman' and r.race_weekend_id is not null and clock<=now()-interval '48 hours' then '48_hour_lock'
    else null end;
  return jsonb_build_object('created_at',clock,'archived_at',a,'readable',reason is distinct from 'archived',
    'editable',reason is null,'reason',reason,'tier',t,'counts',counts);
end;
$$;
revoke all on function onlyfast_private.setup_access_for_owner(uuid,uuid) from public,anon,authenticated;
create function onlyfast_private.setup_access_state(p_setup_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select onlyfast_private.setup_access_for_owner(auth.uid(),p_setup_id)
  where onlyfast_private.setup_policies_2027_enabled();
$$;
revoke all on function onlyfast_private.setup_access_state(uuid) from public,anon;
grant execute on function onlyfast_private.setup_access_state(uuid) to authenticated;
create or replace function public.get_onlyfast_2027_setup_edit_state(p_setup_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select onlyfast_private.setup_access_state(p_setup_id);
$$;

create function onlyfast_private.release_account_access()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('tier',t.tier,'active_class',public.onlyfast_active_race_class(auth.uid()),
    'selection_required',onlyfast_private.needs_release_class(auth.uid(),t.tier),
    'counts',onlyfast_private.active_setup_counts(auth.uid()))
  from (select onlyfast_private.release_2027_membership(auth.uid()) tier) t
  where auth.uid() is not null and onlyfast_private.setup_policies_2027_enabled();
$$;
revoke all on function onlyfast_private.release_account_access() from public,anon;
grant execute on function onlyfast_private.release_account_access() to authenticated;
create or replace function public.get_onlyfast_2027_account_access()
returns jsonb language sql stable security invoker set search_path='' as $$
  select onlyfast_private.release_account_access();
$$;

create function onlyfast_private.release_setup_visible(p_uid uuid,p_id uuid,p_public_share boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select not onlyfast_private.setup_policies_2027_enabled()
    or (p_public_share and onlyfast_private.setup_archived_at(p_uid,p_id) is null)
    or (not p_public_share and p_uid=auth.uid() and (
      onlyfast_private.setup_archived_at(p_uid,p_id) is null
      or onlyfast_private.release_2027_membership(p_uid) in ('pro','factory','team','admin')));
$$;
-- The helper for publicly visible shares uses the share row itself as its authorization.
create function onlyfast_private.release_share_visible(p_share_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select not onlyfast_private.setup_policies_2027_enabled() or exists(
    select 1 from public.shared_setups s where s.id=p_share_id
      and (s.shared_by=auth.uid() or (s.is_public and s.revoked_at is null and (s.expires_at is null or s.expires_at>now())))
      and onlyfast_private.release_setup_visible(s.shared_by,s.setup_id,true));
$$;
revoke all on function onlyfast_private.release_setup_visible(uuid,uuid,boolean),onlyfast_private.release_share_visible(uuid) from public,anon,authenticated;
-- The owner-facing RLS helper fixes the visibility mode so callers cannot probe shared state.
create function onlyfast_private.release_owned_setup_visible(p_uid uuid,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select onlyfast_private.release_setup_visible(p_uid,p_id,false);
$$;
revoke all on function onlyfast_private.release_owned_setup_visible(uuid,uuid) from public,anon;
grant execute on function onlyfast_private.release_owned_setup_visible(uuid,uuid) to authenticated;
grant execute on function onlyfast_private.release_share_visible(uuid) to anon,authenticated;
create policy onlyfast_2027_archive_contents on public.race_setups as restrictive for select to authenticated
  using (onlyfast_private.release_owned_setup_visible(user_id,id));
create policy onlyfast_2027_archive_link on public.onlyfast_onlylaps_session_links as restrictive for select to authenticated
  using (onlyfast_private.release_owned_setup_visible(user_id,onlyfast_session_id));
create policy onlyfast_2027_archive_share on public.shared_setups as restrictive for select to anon,authenticated
  using (onlyfast_private.release_share_visible(id));

create function onlyfast_private.release_timing_visible(p_uid uuid,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select not onlyfast_private.setup_policies_2027_enabled() or (p_uid=auth.uid() and not exists(
    select 1 from public.onlyfast_onlylaps_session_links l where l.onlylaps_session_id=p_id and l.user_id=p_uid
      and not onlyfast_private.release_owned_setup_visible(p_uid,l.onlyfast_session_id)));
$$;
revoke all on function onlyfast_private.release_timing_visible(uuid,uuid) from public,anon;
grant execute on function onlyfast_private.release_timing_visible(uuid,uuid) to authenticated;
create policy onlyfast_2027_archived_timing on public.onlylaps_timing_sessions as restrictive for select to authenticated
  using (onlyfast_private.release_timing_visible(user_id,id));
create policy onlyfast_2027_archived_laps on public.onlylaps_lap_times as restrictive for select to authenticated
  using (onlyfast_private.release_timing_visible(user_id,timing_session_id));
create policy onlyfast_2027_archived_sectors on public.onlylaps_lap_sector_times as restrictive for select to authenticated
  using (onlyfast_private.release_timing_visible(user_id,timing_session_id));
create policy onlyfast_2027_archived_samples on public.onlylaps_telemetry_samples as restrictive for select to authenticated
  using (onlyfast_private.release_timing_visible(user_id,timing_session_id));
create policy onlyfast_2027_archived_analysis on public.onlylaps_session_analysis as restrictive for select to authenticated
  using (onlyfast_private.release_timing_visible(user_id,session_id));

create function onlyfast_private.guard_release_archives()
returns trigger language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); row_value jsonb; rows_to_check jsonb[]; setup_id uuid; access jsonb;
begin
  if uid is null or not onlyfast_private.setup_policies_2027_enabled() then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  rows_to_check:=case when tg_op='UPDATE' then array[to_jsonb(old),to_jsonb(new)]
    when tg_op='DELETE' then array[to_jsonb(old)] else array[to_jsonb(new)] end;
  foreach row_value in array rows_to_check loop
    setup_id:=coalesce(row_value->>'onlyfast_session_id',row_value->>'setup_id',row_value->>'id')::uuid;
    access:=onlyfast_private.setup_access_for_owner(uid,setup_id);
    if access is null or ((tg_table_name<>'race_setups' or tg_op='DELETE' or access->>'reason'<>'48_hour_lock')
      and access->>'editable' is distinct from 'true') then
      raise exception 'SETUP_READ_ONLY' using errcode='42501';
    end if;
  end loop;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function onlyfast_private.guard_release_archives() from public,anon,authenticated;
create trigger aa_onlyfast_2027_archives before update or delete on public.race_setups
  for each row execute function onlyfast_private.guard_release_archives();
create trigger aa_onlyfast_2027_archives before insert or update or delete on public.onlyfast_onlylaps_session_links
  for each row execute function onlyfast_private.guard_release_archives();
create trigger aa_onlyfast_2027_archives before insert or update on public.shared_setups
  for each row execute function onlyfast_private.guard_release_archives();

do $patch$
declare body text;
begin
  body:=pg_get_functiondef('public.list_user_setup_summaries()'::regprocedure);
  if position(E'  ) order by r.created_at desc)' in body)=0 then raise exception 'Setup summary source changed'; end if;
  execute replace(body,E'  ) order by r.created_at desc)',E'  ) || case when onlyfast_private.setup_policies_2027_enabled() then jsonb_build_object(\n    ''archived_at'',onlyfast_private.setup_archived_at(r.user_id,r.id),\n    ''access'',onlyfast_private.setup_access_for_owner(r.user_id,r.id)) else ''{}''::jsonb end order by r.created_at desc)');
  body:=pg_get_functiondef('onlyfast_private.redeem_setup_share(text)'::regprocedure);
  if position('and s.revoked_at is null' in body)=0 then raise exception 'Setup share source changed'; end if;
  execute replace(body,'and s.revoked_at is null','and onlyfast_private.release_setup_visible(s.shared_by,r.id,true) and s.revoked_at is null');
  body:=pg_get_functiondef('onlyfast_private.track_trace_session_detail(uuid)'::regprocedure);
  if position('where id = p_id and user_id = auth.uid()' in body)=0 then raise exception 'Trace session source changed'; end if;
  execute replace(body,'where id = p_id and user_id = auth.uid()',
    'where id=p_id and user_id=auth.uid() and onlyfast_private.release_timing_visible(user_id,id)');
  body:=pg_get_functiondef('onlyfast_private.track_trace_2027(uuid,text,jsonb)'::regprocedure);
  if position('where r.id = setup_id and r.user_id = uid' in body)=0
    or position('where s.id = session_id and s.user_id = uid;' in body)=0 then raise exception 'Trace setup source changed'; end if;
  body:=replace(body,'where r.id = setup_id and r.user_id = uid',
    'where r.id=setup_id and r.user_id=uid and onlyfast_private.release_owned_setup_visible(uid,r.id)');
  body:=replace(body,'where s.id = session_id and s.user_id = uid;',
    'where s.id=session_id and s.user_id=uid and onlyfast_private.release_timing_visible(uid,s.id);');
  body:=replace(body,'from public.onlylaps_timing_sessions s where s.user_id = uid',
    'from public.onlylaps_timing_sessions s where s.user_id=uid and onlyfast_private.release_timing_visible(uid,s.id)');
  body:=replace(body,'and coalesce(public.onlyfast_can_save_setup_class(uid, setup_row.race_class), false);',
    'and coalesce(public.onlyfast_can_save_setup_class(uid,setup_row.race_class),false)
     and (not onlyfast_private.setup_policies_2027_enabled()
        or onlyfast_private.setup_access_for_owner(uid,setup_id)->>''editable'' = ''true'');');
  execute body;
  body:=pg_get_functiondef('onlyfast_private.guard_setup_limits()'::regprocedure);
  if position('SPORTSMAN_BASE_SETUP_LIMIT' in body)=0
    or position('if v_tier=''sportsman'' and onlyfast_private.billing2027_release_started()' in body)=0 then
    raise exception 'Setup limits source changed';
  end if;
  body:=replace(body,'if v_tier=''sportsman'' and onlyfast_private.billing2027_release_started()',$guard$
    if onlyfast_private.setup_policies_2027_enabled() and exists(select 1 from onlyfast_private.setup_archives a
      where a.user_id=new.user_id and a.entity_kind=case when new.race_weekend_id is null then 'base' else 'weekend' end
        and a.entity_id=coalesce(new.race_weekend_id,new.id) and a.archived_at is not null) then
      raise exception 'ARCHIVED_SETUP_READ_ONLY' using errcode='42501';
    end if;
    if v_tier='sportsman' and onlyfast_private.billing2027_release_started()
  $guard$);
  body:=replace(body,'where r.user_id=new.user_id and r.race_weekend_id is null;',
    'where r.user_id=new.user_id and r.race_weekend_id is null and onlyfast_private.setup_archived_at(r.user_id,r.id) is null;');
  body:=replace(body,'where r.user_id=new.user_id and r.race_weekend_id is not null;',
    'where r.user_id=new.user_id and r.race_weekend_id is not null and onlyfast_private.setup_archived_at(r.user_id,r.id) is null;');
  execute body;
end;
$patch$;
notify pgrst,'reload schema';
commit;
