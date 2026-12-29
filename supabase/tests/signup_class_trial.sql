-- Run on a production-equivalent database with the live product registry before release.
-- Requires elevated fixture setup privileges. No store calls. Failures abort the statement.
begin;
-- Disposable fixtures. Successful cases deliberately roll back inside each subtransaction.
do $test$
declare
  uid uuid; plan_id text; d text; c text; result jsonb; sid uuid; checks integer:=0;
begin
  select id into strict plan_id from onlyfast_private.billing2027_products where enabled
    and environment='production' and product_id='app.onlyfast.2027.pro_monthly' and intro_days=14;
  for d,c in select key, value_class from jsonb_each('{"dirt_oval":["Custom Car","Dwarf Cars","Late Model","Lightning Sprints","Midgets","Modified","Non-Wing Sprint Cars","Pro Stock","Pure Stock","Sport Compact","Sport Mod","Winged Sprint Cars","micro_sprint"],"pavement_oval":["Legends","Pavement Late Model","Pavement Modified","Stock Car / ARCA","Street Stock / Sportsman","Mini Stock / Compact"],"road_course":["road_spec_miata","road_gt3","road_gt4","road_prototypes","road_formula_winged","road_formula_non_winged","road_karts","road_legends","road_tcr","road_ta2"]}'::jsonb) a
     cross join lateral jsonb_array_elements_text(a.value) as b(value_class) loop
    uid:=gen_random_uuid();
    begin
      insert into auth.users(id,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
        values(uid,now(),now(),'{}','{}');
      perform set_config('request.jwt.claim.sub',uid::text,true);
      perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
      set local role authenticated;
      if public.onlyfast_can_use_setup_library() then raise exception 'Unexpected experimental access'; end if;
      perform public.save_racing_onboarding_progress('discipline');
      perform public.save_racing_onboarding_progress('vehicle',d);
      begin
        perform public.save_racing_onboarding_progress('plan',case when d='dirt_oval' then 'road_course' else 'dirt_oval' end,c);
        raise exception 'Invalid discipline accepted %',c;
      exception when raise_exception then if sqlerrm<>'CLASS_INVALID' then raise; end if; end;
      result:=public.save_racing_onboarding_progress('plan',d,c);
      if result->>'onboarding_step' is distinct from 'plan' or result->>'onboarding_race_class' is distinct from c
        then raise exception 'Class not saved %',c; end if;
      if public.get_onlyfast_2027_billing_status()->>'tier' is distinct from 'unsubscribed'
        then raise exception 'Unexpected free access %',c; end if;
      begin
        perform public.complete_racing_onboarding();
        raise exception 'Payment gate bypassed %',c;
      exception when raise_exception then if sqlerrm<>'SUBSCRIPTION_REQUIRED' then raise; end if; end;
      reset role;
      insert into onlyfast_private.billing2027_provider_state
        (user_id,provider,provider_key,registry_id,status,started_at,expires_at,trial_ends_at,price_unit,observed_at)
        values(uid,'revenuecat','rollback-check',plan_id,'trialing',now(),now()+interval '14 days',now()+interval '14 days','major',now());
      set local role authenticated;
      if public.get_onlyfast_2027_account_access()->>'selection_required' is distinct from 'false' then raise exception 'Class reselection needed %',c; end if;
      result:=public.complete_racing_onboarding();
      if result->>'active_class' is distinct from c or result->>'active_discipline' is distinct from d
        or result->>'onboarding_step' is distinct from 'complete' then raise exception 'Completion failed %',c; end if;
      if public.onlyfast_is_development_setup_class(c) then
        insert into public.race_setups(user_id,race_class,setup_name,custom_fields) values(uid,c,'Rollback test',
          jsonb_build_object('onlyfast_setup_library_v1',jsonb_build_object('version',1,'race_class',c,
            'values',case when c='micro_sprint' then '{"micro_configuration":"winged"}'::jsonb else '{}'::jsonb end)))
        returning id into sid;
        if not exists(select 1 from public.race_setups where id=sid) then raise exception 'Saved setup hidden %',c; end if;
      end if;
      if exists(select 1 from unnest(array['quarter_midget','junior_sprint','mini_dwarf','GT3','RC Oval','bogus']) x
        where public.onlyfast_canonical_race_class(x) is not null) then raise exception 'Experimental class exposed'; end if;
      raise exception 'discard fixture' using errcode='Z0091';
    exception when sqlstate 'Z0091' then checks:=checks+1;
      when others then raise exception 'Class % failed at %: % %', c,d,sqlstate,sqlerrm;
    end;
    if exists(select 1 from auth.users where id=uid) then raise exception 'Fixture cleanup failed'; end if;
  end loop;
  if checks<>29 then raise exception 'Incomplete matrix'; end if;
end $test$;
rollback;
