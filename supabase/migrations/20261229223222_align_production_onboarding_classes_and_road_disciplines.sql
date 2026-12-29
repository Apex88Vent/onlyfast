-- Existing release gate is shared by onboarding, class changes, setup RLS and Track Trace.
-- Keep hidden and experimental classes restricted and retain snapshot checks.
CREATE OR REPLACE FUNCTION public.onlyfast_small_oval_release_status(p_class text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case lower(trim(coalesce(p_class, '')))
    when 'winged sprint cars' then 'production'
    when 'legends' then 'production'
    when 'pavement late model' then 'production'
    when 'pavement modified' then 'production'
    when 'stock car / arca' then 'production'
    when 'street stock / sportsman' then 'production'
    when 'mini stock / compact' then 'production'
    when 'road_spec_miata' then 'production'
    when 'road_gt3' then 'production'
    when 'road_gt4' then 'production'
    when 'road_prototypes' then 'production'
    when 'road_formula_winged' then 'production'
    when 'road_formula_non_winged' then 'production'
    when 'road_karts' then 'production'
    when 'road_legends' then 'production'
    when 'road_tcr' then 'production'
    when 'road_ta2' then 'production'
    when 'micro_sprint' then 'production'
    when 'quarter_midget' then 'test'
    when 'junior_sprint' then 'test'
    when 'mini_dwarf' then 'test'
    else null end;
$function$
;
CREATE OR REPLACE FUNCTION public.onlyfast_race_discipline(p_class text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when p_class = any(array['Legends','Pavement Late Model','Pavement Modified','Stock Car / ARCA','Street Stock / Sportsman','Mini Stock / Compact']) then 'pavement_oval'
    when p_class = any(array['road_spec_miata','road_gt3','road_gt4','road_prototypes','road_formula_winged','road_formula_non_winged','road_karts','road_legends','road_tcr','road_ta2','GT3','GT4','Prototype','Radical / Sports Racer','Touring Car','Production Track Car','Time Attack','Formula Ford 1600 / FF1600','Formula Ford 2000 / FF2000','Formula Continental','F2000','Formula Mazda','Formula Vee','Formula Atlantic','Formula 4','Junior Formula','Shifter Kart','Clutch Kart']) then 'road_course'
    when p_class = any(array['Road Racing / Superbike','Supersport','Track Day Motorcycle','Supermoto','Flat Track','Mini Moto','Motocross']) then 'motorcycle'
    when p_class = any(array['RC 1/8 Buggy','RC 1/10 Buggy','RC 1/10 4WD Buggy','RC Short Course','RC Touring Car','RC Oval']) then 'rc'
    when p_class is not null then 'dirt_oval'
    else null
  end;
$function$
;

