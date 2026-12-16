-- Testing-only supplement after marketing-agency-seed.sql.
-- Keep ordinary owner checks and restrict the agency identity's shared catalog reads.
do $$
declare
  demo_user uuid;
  target record;
  definition text;
  filter text;
begin
  if public.get_onlyfast_2027_environment()->>'project_ref' is distinct from 'mfzajhnfonrfuiwxgvhe' then
    raise exception 'ONLYFAST_TESTING_PROJECT_REQUIRED';
  end if;
  select u.id into strict demo_user
  from auth.users u
  join public.user_feature_flags f on f.user_id = u.id and f.feature_key = 'marketing_agency_demo' and f.enabled
  where lower(u.email) = 's2s@test.com';

  for target in select * from (values
    ('onlylaps_track_maps', 'user_id'),
    ('onlylaps_track_sector_defaults', 'owner_id'),
    ('shared_setups', 'shared_by')
  ) as t(table_name, owner_column)
  loop
    execute format('drop policy if exists onlyfast_agency_owner_reads on public.%I', target.table_name);
    execute format(
      'create policy onlyfast_agency_owner_reads on public.%I as restrictive for select to authenticated using ((select auth.uid()) is distinct from %L::uuid or %I = (select auth.uid()))',
      target.table_name, demo_user, target.owner_column);
  end loop;

  -- These existing security-definer lookups bypass row policies. Retain their
  -- signatures, grants and authorization logic and add the same owner rule.
  for target in select * from (values
    ('onlyfast_private.community_shared_map_read(uuid)', 'm.id=p_id', 'm.user_id'),
    ('onlyfast_private.community_map_selectable(uuid)', 'm.id=p_id', 'm.user_id'),
    ('onlyfast_private.community_duplicates(uuid,text)', 'x.id<>m.id', 'x.user_id'),
    ('onlyfast_private.redeem_setup_share(text)', 'and s.share_code = p_code', 's.shared_by')
  ) as t(signature, anchor, owner_expression)
  loop
    select pg_get_functiondef(target.signature::regprocedure) into strict definition;
    filter := format(' and (auth.uid() is distinct from %L::uuid or %s=auth.uid())', demo_user, target.owner_expression);
    if position(filter in definition) > 0 then
      continue;
    end if;
    if length(definition) - length(replace(definition, target.anchor, '')) <> length(target.anchor) then
      raise exception 'Unexpected testing function definition for %', target.signature;
    end if;
    execute replace(definition, target.anchor, target.anchor || filter);
  end loop;
end $$;
