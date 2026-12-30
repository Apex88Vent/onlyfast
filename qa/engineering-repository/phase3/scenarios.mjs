import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SETUP_ASSIST_SCHEMAS } from '../../../supabase/functions/_shared/setup-assist-schemas.generated.ts';
import { resolveSetupAssistInput } from '../../../supabase/functions/_shared/setup-assist-input.ts';
import { ROAD_TRACK_ZONES, roadHandlingOptions } from '../../../src/lib/roadTrackFeedback.ts';
import { calculate } from '../phase2/calculations.mjs';
import { hash } from '../intake.mjs';

export const disciplines = {
  dirt_oval:'Dirt Oval',pavement_oval:'Pavement Oval',road_course:'Road Course',motorcycle:'Motorcycle',rc:'RC Racing',
};
export const phases = ['entry','mid','exit'];
const trackOptions = ['heavy','tacky','rubbered-in','dry-slick','dusty'];
export const classDefinitions = Object.entries(SETUP_ASSIST_SCHEMAS).flatMap(([raceClass,schema]) =>
  schema.categories.map(discipline => ({raceClass,discipline,name:schema.name,schema})));

export function zonesFor(discipline) {
  return discipline === 'road_course' ? ROAD_TRACK_ZONES.map(({key,section,label}) => ({
    key,label:key==='road_straightaway' ? 'Straightaway' : section+' '+label,options:roadHandlingOptions(key),
  })) : phases.map((key,index) => ({key,label:['Entry','Middle','Exit'][index],
    options:discipline==='dirt_oval' ? ['tight','loose','perfect'] : ['','tight','loose','perfect']}));
}
const combinations = options => options.reduce((rows,values) => rows.flatMap(row => values.map(value => [...row,value])),[[]]);
const feedbackObject = (zones,picks) => Object.fromEntries(zones.map(({key},index) => [key,picks[index]]));

// The six road zones have 4^6 possible assignments including omitted values.
// Keep the all-good, all-unknown and isolated-zone controls, then cover every level pair.
export function roadSample() {
  const options = zonesFor('road_course').map(zone => zone.options);
  const pool = combinations(options);
  const keys = row => row.flatMap((left,i) => row.slice(i+1).map((right,k) => JSON.stringify([i,i+k+1,left,right])));
  const universe = new Set(pool.flatMap(keys));
  const checked = new Set();
  const chosen = [];
  const take = row => {
    const id = JSON.stringify(row);
    if (checked.has(id)) return;
    checked.add(id);
    chosen.push(row);
    keys(row).forEach(key => universe.delete(key));
  };
  take(options.map(() => 'perfect'));
  take(options.map(() => ''));
  for (const [i,values] of options.entries()) for (const value of values.slice(1,3)) {
    take(options.map((_,index) => index===i?value:'perfect'));
  }
  const candidates = pool.map(row => [row,keys(row)]);
  while (universe.size) {
    let winner;
    let score = 0;
    for (const [row,pairs] of candidates) {
      const matches = pairs.filter(key => universe.has(key)).length;
      if (matches>score) { score=matches; winner=row; }
    }
    if (!winner) throw new Error('Road pairwise coverage incomplete');
    take(winner);
  }
  return chosen;
}

function same(left,right) {
  if (left===right) return true;
  if (!left || !right || typeof left!=='object' || typeof right!=='object' || Array.isArray(left)!==Array.isArray(right)) return false;
  const keys=Object.keys(left);
  return keys.length===Object.keys(right).length && keys.every(key=>Object.hasOwn(right,key)&&same(left[key],right[key]));
}
export function auditArchive(root) {
  const read = name => JSON.parse(readFileSync(join(root,name),'utf8'));
  const classes=read('classes.json'), rows=read('matrix.json'), blind=read('private-key.json'), example=read('format-example.json');
  const dirt=classDefinitions.filter(row=>row.discipline==='dirt_oval');
  if (!Array.isArray(rows) || !same(Object.keys(classes).sort(),dirt.map(row=>row.raceClass).sort())) {
    throw new Error('Archive class set differs from the authoritative dirt roster');
  }
  const byId=new Map(rows.map(row=>[row.id,row]));
  const classFieldDrift=[];
  for (const {raceClass,schema} of dirt) {
    const current=new Set(schema.fields.map(field=>field.key));
    const previous=new Set(classes[raceClass].fields);
    const extra=[...previous].filter(key=>!current.has(key));
    const missing=[...current].filter(key=>!previous.has(key));
    if (extra.length||missing.length) classFieldDrift.push({raceClass,extra,missing});
    for (const values of combinations(phases.map(()=>['tight','loose','perfect']))) {
      const id=raceClass+'/'+values.map(value=>value[0].toUpperCase()).join('');
      const setup=Object.fromEntries(Object.entries({cross_weight:50,rear_weight_pct:55}).filter(([field])=>previous.has(field)));
      if (Object.keys(setup).some(field=>!current.has(field))) throw new Error('Archive uses an obsolete populated field');
      const expected={id,inputs:{raceClass,discipline:'dirt_oval',currentSetup:setup,
        ...Object.fromEntries(phases.map((phase,i)=>[phase+'_handling',values[i]]))},
        protected:phases.filter((_,i)=>values[i]==='perfect'),targets:phases.filter((_,i)=>values[i]!=='perfect')};
      if (!same(byId.get(id),expected)) throw new Error('Archive matrix mismatch at '+id);
    }
  }
  if (byId.size!==rows.length || rows.length!==dirt.length*27 || !same(Object.keys(blind.order).sort(),[...byId.keys()].sort()) ||
      Object.values(blind.order).some(order=>!same([...order].sort(),['A','B','C'])) ||
      !readFileSync(join(root,'OnlyFast-Review.html'),'utf8').includes(blind.run) ||
      Object.keys(example).some(id=>!byId.has(id))) throw new Error('Archive demo artifacts disagree');
  return {rows,summary:{classes:dirt.length,scenarios:rows.length,blindPermutations:rows.length,classFieldDrift}};
}

// Conservative explicit configuration fixtures. A field on a form never proves the part is fitted.
const weightLbs={
  'Dwarf Cars':1125,'Late Model':2340,'Midgets':1060,'Modified':2500,'Non-Wing Sprint Cars':1420,
  'Pro Stock':2960,'Pure Stock':3220,'Sport Compact':2420,'Sport Mod':2520,'Winged Sprint Cars':1450,
  micro_sprint:780,quarter_midget:300,junior_sprint:410,mini_dwarf:500,
  'Pavement Late Model':2900,'Pavement Modified':2700,'GT3':3100,'Legends':1310,
  'Stock Car / ARCA':3290,'Street Stock / Sportsman':3180,'Mini Stock / Compact':2380,
};
const equipment={
  'Dwarf Cars':{facts:{rear:'three-link',front:'coil',rearSpring:'coil',axle:'solid'},adjust:{lf_spring:'front-coil-spring',stagger:'rear-rollout'}},
  Modified:{manufacturer:'harris',model:'harris-2007-2015',facts:{rear:'four-link',front:'coil',rearSpring:'coil',axle:'solid',lateralLocator:'j-bar'},
    adjust:{lr_upper_four_link_setting:'lr-upper-link',rear_stagger:'rear-rollout',lf_spring:'front-coil-spring'}},
  'Sport Mod':{facts:{rear:'three-link',front:'coil',rearSpring:'coil'},adjust:{third_link:'three-link',rear_stagger:'rear-rollout'}},
  'Lightning Sprints':{manufacturer:'hyper',model:'hyper-lightning',facts:{wing:'wingless',front:'coil',rearSpring:'torsion',adjustableLF:'yes'},adjust:{stagger:'rear-rollout',lf_shock_setting:'lf-rebound'}},
  'Winged Sprint Cars':{facts:{wing:'winged',front:'torsion',rearSpring:'torsion'},adjust:{top_wing_angle:'top-wing',rear_stagger:'rear-rollout'}},
  'Non-Wing Sprint Cars':{facts:{wing:'wingless',front:'torsion',rearSpring:'torsion'},adjust:{rear_stagger:'rear-rollout'}},
  micro_sprint:{manufacturer:'hyper',model:'hyper-x4-x7',facts:{wing:'winged',rear:'wishbone',lrCompressionAdjustable:'yes'},
    adjust:{wing_angle:'top-wing',lr_shock_setting:'lr-compression',rear_stagger:'rear-rollout'}},
  'Pavement Late Model':{facts:{front:'coil',rearSpring:'coil'},adjust:{lf_spring_rate:'front-coil-spring',brake_bias:'brake-bias'}},
  'GT3':{facts:{front:'coil',rearSpring:'coil'},adjust:{brake_bias:'brake-bias'}},
  road_formula_winged:{manufacturer:'dallara',model:'dallara-f308',facts:{wing:'winged'},
    adjust:{front_wing_flap_angle_degrees:'top-wing'}},
  road_formula_non_winged:{facts:{wing:'wingless',front:'coil',rearSpring:'coil'},adjust:{lf_spring_rate_lb_in:'front-coil-spring'}},
  road_karts:{facts:{vehicleLayout:'kart',axle:'solid'},adjust:{front_toe_sniper_grid_units_mm:'kart-front-toe'}},
};
const baseValues={rear_stagger:1.75,stagger:1.25,lf_spring:250,lf_spring_rate:325,lr_upper_four_link_setting:'12 degrees',
  third_link:'8 degrees',lf_shock_setting:'Rebound setting 5',lr_shock_setting:'Compression setting 5',
  top_wing_angle:21,wing_angle:22,brake_bias:56};
const roadValues={
  track_date_session:'Synthetic circuit · practice',track_name_layout:'Synthetic circuit · full course',
  track_name_session_date:'Synthetic circuit · practice',track_name_date_session:'Synthetic circuit · practice',
  air_temp_track_temp:'74°F ambient / 91°F track',ambient_temp_track_temp:'74°F ambient / 91°F track',
  ambient_temp_track_temp_humidity:'74°F ambient / 91°F track / 45% humidity',
  weather_conditions_track_temp:'Dry / 91°F track',ambient_temp_track_temp_track_condition_dry_damp_wet:'74°F ambient / 91°F track / dry',
  fuel_level_liters_total_weight_kg:'18 L / 585 kg',static_front_ride_height_mm_static_rear_ride_height_mm:'24 mm front / 41 mm rear',
  front_wing_flap_angle_degrees:8,lf_spring_rate_lb_in:275,front_toe_sniper_grid_units_mm:'0 mm',
};
const safetyPreserve = { 'rear-rollout':phases, 'front-coil-spring':phases,'top-wing':phases,'three-link':phases,
  'lr-upper-link':phases,'lf-rebound':phases,'lr-compression':phases,'brake-bias':['entry'] };

function alternatives(discipline) {
  if(discipline==='dirt_oval')return [
    {key:'dry-slick',label:'Dry slick',selected:'dry-slick',complete:true},
    {key:'heavy',label:'Heavy / wet',selected:'heavy',complete:true},
    {key:'tacky',label:'Tacky',selected:'tacky',complete:true,telemetry:true},
    {key:'rough',label:'Rough / uneven',note:'Track inspection noted an uneven surface.',complete:true,telemetry:true},
    {key:'rubbered',label:'Rubbered-in',selected:'rubbered-in',complete:true},
    {key:'changing',label:'Changing grip',selected:'tacky',note:'Previous session track condition was heavy. Current selection is tacky.',complete:true,telemetry:true},
    {key:'unknown',label:'Unknown / incomplete'},
  ];
  if(discipline==='pavement_oval')return [
    {key:'baseline',label:'Unknown / incomplete'},
    {key:'rubbered',label:'Rubbered-in',selected:'rubbered-in',complete:true,telemetry:true},
    {key:'changing',label:'Changing surface',note:'Rubber buildup increased since the previous session.',complete:true},
  ];
  if(discipline==='road_course')return [
    {key:'baseline',label:'Unknown / incomplete'},
    {key:'dry',label:'Dry surface',note:'Track inspection recorded dry pavement.',complete:true,telemetry:true},
    {key:'changing',label:'Changing session conditions',note:'The track dried in patches since the previous session.',complete:true},
  ];
  if(discipline==='motorcycle')return [
    {key:'baseline',label:'Unknown / incomplete'},
    {key:'setup',label:'Documented setup and surface',complete:true},
    {key:'changing',label:'Changing session conditions',note:'The surface changed since the previous session.',complete:true},
  ];
  return [
    {key:'baseline',label:'Unknown / incomplete'},
    {key:'setup',label:'Documented surface and traction',complete:true},
    {key:'changing',label:'Changing traction',note:'Track traction changed since the previous session.',complete:true},
  ];
}

function completeSetup(raceClass,discipline,index,variant,group) {
  const setup={...group};
  const info=equipment[raceClass]||{facts:{},adjust:{}};
  const fields=SETUP_ASSIST_SCHEMAS[raceClass].fields;
  const keys=new Map(fields.map(field=>[field.key,field]));
  const set=(field,value)=>{ if(keys.has(field)&&(!keys.get(field).activeWhen||setup[keys.get(field).activeWhen.key]===keys.get(field).activeWhen.value))setup[field]=value; };
  if(raceClass==='micro_sprint') set('micro_configuration','winged');
  const facts={...info.facts};
  const adjust={...info.adjust};
  if(discipline==='motorcycle'){
    Object.assign(facts,{vehicleLayout:'two-wheel',front:'fork'});
    Object.assign(adjust,{fork_preload:'fork-preload',fork_compression:'fork-compression',shock_rebound:'motorcycle-shock-rebound'});
    for(const [key,value] of Object.entries({rider_weight:172,front_rider_sag:32,rear_rider_sag:35,
      front_static_sag:18,rear_static_sag:11,fork_preload:6,fork_compression:10+index%3,shock_rebound:11,track_temperature:76}))set(key,value);
  } else if(discipline==='rc'){
    const touring=raceClass==='RC Touring Car';
    Object.assign(facts,{vehicleLayout:'rc',front:'independent',rear:'independent'});
    Object.assign(adjust,{front_toe:'rc-front-toe',rear_toe:'rc-rear-toe',front_droop:'rc-droop'});
    const surfaceField=keys.get('surface');
    const desired=touring?'asphalt':'dirt';
    const selected=surfaceField?.options?.find(option=>option.value.toLowerCase()===desired)?.value;
    if(!surfaceField?.options?.length||selected)set('surface',selected||desired);
    const tractionField=keys.get('traction_level');
    const traction=variant.key==='changing'?'medium':'high';
    if(!tractionField?.options?.length||tractionField.options.some(option=>option.value===traction))set('traction_level',traction);
    for(const [key,value] of Object.entries({front_ride_height:touring?5.5:25,rear_ride_height:touring?6:27,front_toe:-0.5,
      rear_toe:2+index%3/4,front_droop:touring?4:18}))set(key,value);
  } else if(raceClass!=='Custom Car'){
    if (weightLbs[raceClass]) {
      const total=weightLbs[raceClass]+(index%3)*4;
      const corner=[0.23,0.24,0.28].map(fraction=>Math.round(total*fraction));
      corner.push(total-corner.reduce((a,b)=>a+b,0));
      const [lf,rf,lr,rr]=corner;
      ['lf','rf','lr','rr'].forEach((key,i)=>{set(key+'_corner_weight',corner[i]); if(keys.get(key+'_weight')?.unit==='lb')set(key+'_weight',corner[i]);});
      for(const [key,value] of Object.entries({total_weight:total,cross_weight:100*(rf+lr)/total,rear_weight_pct:100*(lr+rr)/total,
        front_weight_pct:100*(lf+rf)/total,front_weight:lf+rf,rear_weight:lr+rr,left_weight:lf+lr,right_weight:rf+rr}))set(key,Number(value.toFixed(2)));
    }
    for(const [field,value] of Object.entries(baseValues))if(Object.hasOwn(adjust,field)){
      const spring=field.startsWith('lf_spring')&&raceClass==='Modified'?600:value;
      set(field,typeof spring==='number' ? spring+(field.includes('stagger')?(index%3)*0.25:0) : spring);
    }
    const preferred=discipline==='road_course'?['track_temperature','ambient_temperature']:['wheelbase','gear_ratio','final_drive'];
    for(const field of preferred) {
      if(keys.has(field) && discipline==='road_course')set(field,field==='track_temperature'?91:74);
    }
    if(discipline==='road_course')for(const [key,value] of Object.entries(roadValues)){
      // Combined mass and ride-height fields are vehicle-specific, even where sheets share their name.
      if(['fuel_level_liters_total_weight_kg','static_front_ride_height_mm_static_rear_ride_height_mm'].includes(key)&&
        raceClass!=='road_formula_winged')continue;
      set(key,value);
    }
  }
  const adjustments=Object.fromEntries(Object.entries(adjust).filter(([field])=>Object.hasOwn(setup,field))
    .map(([field,id])=>[field,{id,value:setup[field],unit:keys.get(field)?.unit||null,potentialZones:
      discipline==='road_course'?zonesFor(discipline).filter(zone=>id==='brake-bias'?zone.key.endsWith('entry'):zone.key!=='road_straightaway').map(zone=>zone.key)
        : safetyPreserve[id] || phases}]));
  return {setup,vehicle:{raceClass,discipline,domain:discipline==='rc'?'rc':'real',
    surface:discipline==='dirt_oval'?'dirt':discipline==='rc'?setup.surface||null:discipline==='motorcycle'?null:'asphalt',
    ...(info.manufacturer?{manufacturer:info.manufacturer,model:info.model}:{}),facts,adjustments},fields};
}

function makeScenario(descriptor,picks,variant,index,baseline) {
  const {raceClass,discipline,schema}=descriptor;
  const zones=zonesFor(discipline);
  const feedback=feedbackObject(zones,picks);
  const supplied=discipline==='road_course'?{...feedback}:Object.fromEntries(phases.map(p=>[p+'_handling',feedback[p]]));
  const group={...(raceClass==='quarter_midget'?{surface:discipline==='dirt_oval'?'dirt':'pavement'}:{}),
    ...(discipline==='road_course'?supplied:{})};
  const {setup,vehicle,fields}=variant.complete ? completeSetup(raceClass,discipline,index,variant,group) : {
    setup:{...baseline?.inputs.currentSetup,...group},vehicle:{raceClass,discipline,domain:discipline==='rc'?'rc':'real',
      surface:discipline==='dirt_oval'?'dirt':discipline==='road_course'||discipline==='pavement_oval'?'asphalt':null,facts:{},adjustments:{}},fields:schema.fields,
  };
  if(variant.selected){if(!trackOptions.includes(variant.selected))throw new Error('Invalid selected condition');setup.trackCondition=variant.selected;}
  if(variant.note)setup.notes='Crew observation: '+variant.note;
  const request={raceClass,discipline,currentSetup:setup,...(discipline==='road_course'?{}:supplied)};
  if(resolveSetupAssistInput(raceClass,discipline,setup).discipline!==discipline)throw new Error('Scenario schema mismatch');
  const setupFields=fields.filter(field=>Object.hasOwn(setup,field.key)).map(field=>({
    key:field.key,label:field.label,unit:field.unit??null,value:setup[field.key],origin:'supplied',
  }));
  const track={label:variant.label,selection:variant.selected||null,note:variant.note||null,
    origin:variant.selected||variant.note?'supplied':'unknown'};
  // These are same-session synthetic facts supported by the existing linked telemetry path.
  const telemetry=variant.telemetry ? {origin:'measured-synthetic',laps:3,fastestLapMs:discipline==='road_course'?96800:17800} : null;
  const id=baseline?.id&&variant.key==='baseline' ? baseline.id : discipline+'/'+raceClass+'/'+
    (discipline==='road_course'?index.toString().padStart(2,'0'):picks.map(value=>value?value[0].toUpperCase():'U').join(''))+'/'+variant.key;
  return {id,raceClass,discipline,label:schema.name,variant:variant.key,feedback,zones,request,vehicle,track,setupFields,telemetry,
    completeness:raceClass==='Custom Car'?'missing-sheet':variant.complete&&setupFields.length?'documented-fixture':'incomplete',
    protected:zones.filter(({key})=>feedback[key]==='perfect').map(({key})=>key),
    targets:zones.filter(({key})=>feedback[key]&&feedback[key]!=='perfect').map(({key})=>key),
    inputHash:hash(JSON.stringify({request,vehicle,track,telemetry}))};
}

export function generateScenarios(audit) {
  const indexed=new Map(audit.rows.map(row=>[row.id,row]));
  const road=roadSample();
  return classDefinitions.flatMap(descriptor=>{
    const {discipline,raceClass}=descriptor;
    const values=discipline==='road_course'?road:combinations(zonesFor(discipline).map(zone=>zone.options));
    return values.flatMap((picks,index)=>{
      const baseline=discipline==='dirt_oval'?indexed.get(raceClass+'/'+picks.map(val=>val[0].toUpperCase()).join('')):null;
      const variants=alternatives(discipline);
      if(baseline)variants.unshift({key:'baseline',label:'Archive baseline'});
      return variants.map(variant=>makeScenario(descriptor,picks,variant,index,baseline));
    });
  });
}

export function derivedCalculations(scenario) {
  const scale=['lf','rf','lr','rr'].map(prefix=>scenario.setupFields.find(field=>field.key===prefix+'_corner_weight'&&field.unit==='lb'));
  if(scale.some(field=>!field || typeof field.value!=='number'))return [];
  const inputs=Object.fromEntries(scale.map((field,index)=>[['lfN','rfN','lrN','rrN'][index],field.value*4.4482216152605]));
  return ['corner-percentages','cross-weight'].map(id=>({id,origin:'calculated',inputs,...calculate(id,inputs)}));
}
