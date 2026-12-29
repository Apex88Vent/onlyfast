-- Align late automatic and batch enrollment with the actual production launch.
-- Existing cohort rows and their claim windows remain untouched.
do $$
declare fn regprocedure; src text; cutoff timestamptz;
begin
 select starts_at into strict cutoff from onlyfast_private.billing2027_release_controls where control='january_activation' and enabled;
 if cutoff is null or cutoff>now() then raise exception 'Missing active launch';end if;
 foreach fn in array array['onlyfast_private.billing2027_enroll_rookie()'::regprocedure,'public.billing2027_capture_rookie_cohort()'::regprocedure] loop
   src:=pg_get_functiondef(fn);
   if position('2027-01-01T08:00:00Z' in src)=0 then raise exception 'Review changed cutoff';end if;
   execute replace(src,'''2027-01-01T08:00:00Z''',quote_literal(least(cutoff,'2027-01-01T08:00:00Z'::timestamptz)));
 end loop;
end $$;
CREATE OR REPLACE FUNCTION onlyfast_private.complete_racing_onboarding()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_s public.user_subscriptions%rowtype;
  v_class text;
  v_existing text;
  v_tier text;
begin
  if v_uid is null then raise exception 'CLASS_AUTH_REQUIRED'; end if;
  select * into v_s from public.user_subscriptions where user_id = v_uid for update;
  if (public.get_active_race_class_state() ->> 'onboarding_step') = 'complete' then return public.get_active_race_class_state(); end if;
  v_class := public.onlyfast_canonical_race_class(v_s.onboarding_race_class);
  if v_s.onboarding_step is distinct from 'plan' or v_class is null
    or not public.onlyfast_class_supports_discipline(v_class, v_s.onboarding_discipline) then
    raise exception 'ONBOARDING_INCOMPLETE';
  end if;
  v_tier:=onlyfast_private.billing2027_tier(v_uid);
  if v_tier is null or v_tier='unsubscribed' then raise exception 'SUBSCRIPTION_REQUIRED';end if;
  v_existing := public.onlyfast_active_race_class(v_uid);
  update public.user_subscriptions set
    active_race_class = coalesce(v_existing, v_class),
    active_racing_discipline = coalesce(public.onlyfast_race_discipline(v_existing), v_s.onboarding_discipline),
    onboarding_plan = v_tier, onboarding_step = 'complete'
  where user_id = v_uid;
  return public.get_active_race_class_state();
end;
$function$;