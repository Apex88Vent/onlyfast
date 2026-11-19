import type { ClassConfig, ClassSection, FieldDef } from './classConfigs.ts';

// Existing race_class identities, never aliases/new registrations.
export const REFINED_DIRT_CLASSES = ['Modified', 'Sport Mod', 'Pure Stock', 'Sport Compact', 'Midgets', 'Non-Wing Sprint Cars', 'Winged Sprint Cars'] as const;
export const DIRT_SCHEMA_IDS: Record<string, string> = {
  Modified: 'dirt_modified_v1', 'Sport Mod': 'sport_mod_v1', 'Pure Stock': 'pure_stock_v1',
  'Sport Compact': 'sport_compact_v1', Midgets: 'dirt_midget_v1',
  'Non-Wing Sprint Cars': 'non_wing_sprint_v1', 'Winged Sprint Cars': 'winged_sprint_v1',
};
const n = (key: string, label: string, unit?: string): FieldDef => ({ key, label: unit ? `${label} (${unit})` : label, unit, type: 'number', step: 'any' });
const t = (key: string, label: string, unit?: string): FieldDef => ({ ...n(key, label, unit), type: 'text', step: undefined });
const at = (ends: readonly string[], fields: FieldDef[]) => ends.flatMap(c => fields.map(f => ({ ...f, key: `${c}_${f.key}`, label: `${c.toUpperCase()} ${f.label}` })));
const all = (fields: FieldDef[]) => at(['lf', 'rf', 'lr', 'rr'], fields);
const front = (fields: FieldDef[]) => at(['lf', 'rf'], fields);
const rear = (fields: FieldDef[]) => at(['lr', 'rr'], fields);
const section = (id: string, title: string, fields: FieldDef[], layout?: 'four-corners'): ClassSection => ({ id, title, fields, icon: 'car', layout });
const context = (stock = false, event = true) => [t(stock ? 'sc_track' : 'session_track', 'Track'), t('track_condition', 'Track condition / surface'),
  ...(event ? [t('event_name', 'Event')] : []), t(stock ? 'sc_date' : 'session_date', 'Date'), t('session_name', 'Session')];
const weights = (full = false, stock = false) => [n('total_weight', 'Total weight with driver', 'lb'),
  ...(full ? [stock ? t('front_weight', 'Front weight', 'lb') : n('front_weight', 'Front weight', 'lb'), n('front_weight_pct', 'Front weight', '%')] : []),
  stock ? t('rear_weight', 'Rear weight', 'lb') : n('rear_weight', 'Rear weight', 'lb'), n('rear_weight_pct', 'Rear weight', '%'),
  stock ? t('left_weight', 'Left weight', 'lb') : n('left_weight', 'Left weight', 'lb'), n('left_side_pct', 'Left weight', '%'),
  ...(full ? [n('right_weight', 'Right weight', 'lb'), n('right_weight_pct', 'Right weight', '%')] : []), n('cross_weight', 'Cross weight', '%')];
const stagger = [n('front_stagger', 'Front stagger', 'in'), n('rear_stagger', 'Rear stagger', 'in')];
const toe = (stock = false) => [t(stock ? 'toe_out' : 'toe', 'Front total toe / toe-out', 'in / fraction'),
  ...(stock ? [] : [{ key: 'toe_direction', label: 'Toe direction', type: 'select' as const, options: [{ value: '', label: 'Select' }, { value: 'out', label: 'Out' }, { value: 'in', label: 'In' }] }])];
const heights = [n('front_ride_height', 'Front frame ride height', 'in'), n('rear_ride_height', 'Rear frame ride height', 'in')];
const temps = [n('temperature_inner', 'Tire temperature — inside', '°F'), n('temperature_middle', 'Tire temperature — middle', '°F'), n('temperature_outer', 'Tire temperature — outside', '°F')];
const pressures = (cold = 'pressure') => [n(cold, 'Tire pressure — cold', 'psi'), n('hot_pressure', 'Tire pressure — hot', 'psi')];
const circumference = n('tire_circumference', 'Tire circumference / rollout', 'in');
const tires = (cold = 'pressure', size = true, rollout = true) => [...pressures(cold), ...(size ? [t('tire_size', 'Tire size')] : []), ...(rollout ? [circumference] : []), ...temps];
const alignment = [n('camber', 'Camber', 'deg'), n('caster', 'Caster', 'deg')];
const shock = t('shock', 'Shock brand / model / valving');
const damper = [t('compression', 'Compression / bump setting', 'clicks / valving'), t('rebound', 'Rebound setting', 'clicks / valving')];
const spring = n('spring', 'Spring rate', 'lb/in');
const cornerWeight = n('corner_weight', 'Corner weight', 'lb');
const birdcage = [t('birdcage_upper_hole', 'Birdcage upper bar index / mount hole'), t('birdcage_lower_hole', 'Birdcage lower bar index / mount hole')];

export const REFINED_DIRT_SECTIONS: Record<string, ClassSection[]> = {
  Modified: [
    section('modified-general', 'General Chassis', [...context(), n('ambient_temperature', 'Ambient temperature', '°F'), n('track_temperature', 'Track temperature', '°F'),
      n('fuel', 'Fuel load', 'gal'), ...weights(true), ...stagger, ...toe()]),
    section('modified-corners', 'Four Corners', [...all([shock, spring, cornerWeight, ...tires(), n('camber', 'Camber', 'deg'), n('ride_height', 'Frame rail ride height', 'in')]),
      ...all(damper),
      ...front([n('spring_free_length', 'Spring free length', 'in'), n('caster', 'Caster', 'deg'), t('upper_control_arm_hole', 'Upper control arm mount hole'),
        t('lower_control_arm_hole', 'Lower control arm mount hole'), t('steering_arm_hole', 'Steering arm / Ackermann attachment hole')]),
      n('lr_slider_spring_rate', 'LR slider spring rate', 'lb/in'), t('lr_slider_preload', 'LR slider preload', 'turns / in'),
      ...rear([t('toe', 'Rear toe', 'in / fraction'), ...birdcage, t('trailing_arm', 'Lower trailing arm angle / hole', 'deg / hole'), t('upper_four_link_setting', 'Upper four-link bar angle / hole', 'deg / hole')]),
      t('rr_axle_lead_lag', 'RR axle lead / lag', 'in / reference')], 'four-corners'),
    section('modified-rear', 'Rear End / Linkage / Drivetrain', [t('pull_bar_rate', 'Pull-bar spring rate / rubber puck stack', 'lb/in / color / count'),
      n('pull_bar_angle', 'Pull-bar angle', 'deg'), t('pull_bar_preload', 'Pull-bar preload', 'turns / in'), t('lift_arm_shock', 'Lift arm / 90-10 shock brand / valving'),
      n('panhard_chassis_height', 'J-Bar / Panhard chassis mount height', 'in'), n('panhard_pinion_height', 'J-Bar / Panhard pinion mount height', 'in'),
      n('panhard_bar', 'J-Bar angle', 'deg'), t('gear_ratio', 'Rear-end gear ratio'), t('transmission_gear', 'Transmission gear'), n('brake_bias', 'Front brake bias', '%'), t('proportioning_valve', 'Proportioning valve setting')]),
  ],
  'Sport Mod': [
    section('sport-mod-general', 'General Chassis', [...context(), ...weights(true), n('minimum_class_weight', 'Minimum class weight', 'lb'), n('nose_height', 'Nose height', 'in'),
      n('spoiler_height', 'Spoiler height', 'in'), ...stagger, ...toe()]),
    section('sport-mod-corners', 'Four Corners', [...all([shock, spring, cornerWeight, ...pressures(), t('tire_size', 'Tire size'), ...temps, n('ride_height', 'Ride height', 'in')]),
      ...front([...alignment, t('tire_compound', 'Tire compound'), t('spindle_type', 'Spindle type'), n('spindle_height', 'Spindle height', 'in')]),
      ...rear([circumference, t('trailing_arm_frame_hole', 'Control / trailing arm frame hole'), t('trailing_arm_axle_hole', 'Control / trailing arm axle hole')])], 'four-corners'),
    section('sport-mod-rear', 'Rear Suspension / Drivetrain', [n('top_link_length', 'Top link length', 'in'), t('top_link_chassis_hole', 'Top link chassis-side mount hole'),
      t('top_link_axle_hole', 'Top link axle-side mount hole'), n('third_link', 'Top link angle', 'deg'), n('panhard_frame_height', 'Panhard bar frame height', 'in'),
      n('panhard_axle_height', 'Panhard bar axle height', 'in'), t('gear_ratio', 'Gear ratio'), t('transmission_gear', 'Transmission gear (if applicable)'), n('brake_bias', 'Front brake bias', '%')]),
  ],
  'Pure Stock': [
    section('pure-stock-general', 'General Chassis', [...context(true, false), ...weights(true, true), ...stagger, ...toe(true), n('front_bump_clearance', 'Front bump-stop clearance', 'in')]),
    section('pure-stock-corners', 'Four Corners', [...all([t('shock_brand', 'Shock brand'), t('shock_part_number', 'Shock part number / rule specification'), n('spring_rate', 'Spring rate', 'lb/in'),
      n('weight', 'Corner weight', 'lb'), ...tires('air_pressure'), n('ride_height', 'Frame ride height', 'in')]), ...front(alignment),
      ...rear([t('upper_trailing_arm_bushing', 'Upper trailing arm bushing type'), t('lower_trailing_arm_bushing', 'Lower trailing arm bushing type')])], 'four-corners'),
    section('pure-stock-drive', 'Drivetrain / Rear End', [n('pinion_angle', 'Pinion angle', 'deg'), t('gear_ratio', 'Rear-end gear ratio'), t('differential_type', 'Differential type'), t('brake_bias_adjuster', 'Brake bias adjuster setting', 'turns / position')]),
  ],
  'Sport Compact': [
    section('sport-compact-general', 'General Chassis', [...context(false, false), t('car_make', 'Car make'), t('car_model', 'Car model'),
      { key: 'drive_type', label: 'Drivetrain layout (optional)', type: 'select', options: [{ value: '', label: 'Select' }, { value: 'fwd', label: 'FWD' }, { value: 'rwd', label: 'RWD' }] },
      ...weights(true), n('strut_tower_distance', 'Front strut tower distance', 'in'), ...stagger, ...toe(), t('rear_toe', 'Rear total toe (+ out / − in)', 'in / fraction')]),
    section('sport-compact-corners', 'Four Corners', all([t('shock', 'Strut / shock brand / specification'), spring, cornerWeight, n('camber', 'Camber', 'deg'),
      ...tires('pressure', true, false), t('tread_type', 'Tread type'), n('ride_height', 'Ride height', 'in')]), 'four-corners'),
    section('sport-compact-drive', 'Drivetrain / Differential', [t('transmission_type', 'Transmission type'), t('gear_ratio', 'Final drive ratio'), t('differential_type', 'Differential type'), t('brake_bias', 'Front brake bias setting', '% / position')]),
  ],
  Midgets: [
    section('midget-general', 'General Chassis', [...context(), t('engine_specification', 'Engine specification'), ...weights(), ...heights, ...stagger,
      n('front_axle_width', 'Front axle width', 'in'), t('front_axle_offset', 'Front axle offset', 'in / reference'), n('rear_axle_width', 'Rear axle width', 'in'), t('rear_axle_offset', 'Rear axle offset', 'in / reference'), ...toe()]),
    section('midget-corners', 'Four Corners', [...all([shock, t('spring', 'Torsion bar size / rate or spring rate', 'diameter / rate (specify)'), cornerWeight, ...tires('pressure', false)]),
      ...front([...alignment, n('torsion_arm_length', 'Torsion arm length', 'in'), t('radius_rod_holes', 'Radius rod mounting holes')]), ...rear([t('torsion_stop', 'Torsion bar stop adjustment', 'turns / height'), ...birdcage])], 'four-corners'),
    section('midget-drive', 'Rear Geometry / Drivetrain', [t('jacobs_ladder_strap', "Jacob’s ladder strap length", 'in / reference'), t('jacobs_ladder_mount', "Jacob’s ladder chassis height / hole", 'in / hole'),
      t('rear_axle_alignment', 'Rear axle alignment / lead', 'in / reference'), t('gearbox_ratio', 'In / Out gearbox ratio'), t('drop_gears', 'Drop gears', 'tooth pair / code'), t('gear_ratio', 'Rear-end ring & pinion ratio'), t('brake_bias_adjuster', 'Brake bias adjuster position')]),
  ],
  'Non-Wing Sprint Cars': [
    section('non-wing-general', 'General Chassis', [...context(), ...weights(), ...heights, ...stagger, t('front_axle_offset', 'Front axle offset', 'in / left or right of center'), ...toe()]),
    section('non-wing-linkage', 'Suspension Linkage / Roll Centers', [t('front_panhard_height', 'Front Panhard / T-Bar height', 'in / position'),
      t('jacobs_ladder_paddle', "Rear Jacob’s ladder paddle height / hole", 'in / hole'), t('jacobs_ladder_strap', "Rear Jacob’s ladder strap length / hole", 'in / hole'), t('steering_arm_hole', 'Drag link steering / Ackermann hole')]),
    section('non-wing-corners', 'Four Corners', [...all([shock, t('torsion_bar', 'Torsion bar diameter / size'), t('torsion_stop', 'Torsion stop turns / height', 'turns / in'), cornerWeight, ...tires('pressure', false)]),
      ...front([...damper, ...alignment, n('upper_radius_rod_angle', 'Upper radius rod angle', 'deg'), n('lower_radius_rod_angle', 'Lower radius rod angle', 'deg')]),
      ...rear([...birdcage, n('axle_spacer', 'Axle spacer width', 'in')])], 'four-corners'),
    section('non-wing-drive', 'Engine / Fuel / Drivetrain', [t('injection_system', 'Fuel injection system'), t('main_bypass_jet', 'Main fuel bypass jet size'), t('high_speed_bypass_jet', 'Secondary / high-speed bypass jet size'),
      t('gearbox_ratio', 'In / Out direct-drive gearbox ratio'), t('quick_change_gear_pair', 'Quick-change rear-end gear pair'), t('gear_ratio', 'Final gear ratio'), t('brake_bias_valve', 'In-cockpit brake bias valve setting')]),
  ],
  'Winged Sprint Cars': [
    section('winged-general', 'General / Aero Platform', [...context(), ...weights(), ...heights, ...stagger]),
    section('winged-top-wing', 'Top Wing', [t('top_wing_size', 'Top wing size'), t('top_wing_position', 'Top wing position — forward / aft on slider', 'in / position'), n('top_wing_angle', 'Top wing angle', 'deg'), t('top_wing_sideboard', 'Top wing sideboard angle / Gurney lip', 'deg / configuration')]),
    section('winged-nose-wing', 'Nose Wing', [t('nose_wing_size', 'Nose wing size'), t('nose_wing_mount_hole', 'Nose wing mounting hole'), n('nose_wing_angle', 'Nose wing angle', 'deg')]),
    section('winged-corners', 'Four Corners', [...all([t('shock_setting', 'Shock brand / valving'), t('torsion_bar', 'Torsion bar size / diameter'), t('turns_off_block', 'Torsion stop setting', 'turns / height'), cornerWeight, ...tires('cold_pressure', false)]),
      ...front([...alignment, n('radius_rod_angle', 'Radius rod angle', 'deg'), t('radius_rod_chassis_hole', 'Radius rod chassis mounting hole')]), ...rear([...birdcage, t('radius_rod_hole', 'Radius rod mounting hole')])], 'four-corners'),
    section('winged-drive', 'Drivetrain / Fuel Injection', [t('main_bypass_nozzle', 'Main fuel bypass nozzle size'), n('high_speed_bypass_pressure', 'High-speed bypass valve pressure', 'psi'), t('high_speed_bypass_nozzle', 'High-speed bypass nozzle size'),
      t('wing_slider_status', 'Cockpit wing slider hydraulic pressure / status', 'psi / status'), t('quick_change_gear_set', 'Quick-change gear set number / tooth pair'), n('final_drive', 'Final gear ratio'), t('rear_brake_master_bias', 'Rear brake master-cylinder bias setting')]),
  ],
};

export function isRefinedDirtClass(id?: string): boolean { return REFINED_DIRT_CLASSES.some(c => c.toLowerCase() === (id || '').trim().toLowerCase()); }
export function isLegacyRefinedDirtClass(id?: string): boolean { return isRefinedDirtClass(id) && (id || '').trim().toLowerCase() !== 'winged sprint cars'; }
export function flatConfigFields(config: ClassConfig): FieldDef[] {
  return [...config.generalFields, ...front(config.frontCornerFields), ...rear(config.rearCornerFields), ...config.suspensionFields, ...config.extraSections.flatMap(s => s.fields)];
}
export function refineDirtConfig(id: string, previous: ClassConfig): ClassConfig {
  const sections = REFINED_DIRT_SECTIONS[id].map(s => ({ ...s, fields: s.fields.map(f => ({ ...f, section: s.id, applicableClass: id, applicableCategory: 'dirt_oval' })) }));
  const currentKeys = new Set(sections.flatMap(s => s.fields.map(f => f.key)));
  // Historical fields remain editable only when populated. They do not inflate
  // blank new sheets or disappear from saved snapshots when no longer primary.
  const legacyFields = flatConfigFields(previous).filter(f => !currentKeys.has(f.key)).map(f => ({ ...f, type: f.type || 'text' as const,
    section: `${DIRT_SCHEMA_IDS[id]}_legacy`, applicableClass: id, applicableCategory: 'dirt_oval' }));
  return { ...previous, category: 'dirt_oval', family: 'dirt_oval_refined', schemaId: DIRT_SCHEMA_IDS[id], layout: 'sections',
    generalFields: [], frontCornerFields: [], rearCornerFields: [], suspensionFields: [], extraSections: sections, legacyFields };
}
