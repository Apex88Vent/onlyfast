import type { ClassSection, FieldDef } from './classConfigs.ts';
import { CLASS_10, OFFROAD_RALLY, TROPHY_TRUCK, type OffroadBetaClass } from './offroadRally.ts';

export const TERRAIN_OPTIONS = [
  'Deep Sand', 'Sand Whoops', 'Hard Pack', 'Silt', 'Rocky Wash', 'Rocky G-Outs',
  'High-Speed Graded Roads', 'Technical Twisties', 'Mixed Terrain', 'Other',
] as const;

export type OffroadField = FieldDef & {
  control?: 'terrain' | 'additional';
  itemLabel?: string;
  firstItem?: number;
};
export interface OffroadFieldGroup { title: string; fields: OffroadField[] }
export interface OffroadSection extends ClassSection {
  fields: OffroadField[];
  groups: OffroadFieldGroup[];
  corners?: OffroadSection[];
}

const field = (key: string, label: string, unit?: string): OffroadField => ({
  key, label: unit ? label + ' (' + unit + ')' : label, unit, type: 'text',
});
const select = (key: string, label: string, options: readonly string[]): OffroadField => ({
  key, label, type: 'select', options: [
    { value: '', label: 'Select' }, ...options.map(value => ({ value, label: value })),
  ],
});
const group = (title: string, fields: OffroadField[]): OffroadFieldGroup => ({ title, fields });
const additional = (key: string, label: string, itemLabel: string, firstItem: number): OffroadField =>
  ({ ...field(key, label), control: 'additional', itemLabel, firstItem });
const section = (id: string, title: string, groups: OffroadFieldGroup[]): OffroadSection => ({
  id, title, icon: 'car', groups, fields: groups.flatMap(entry => entry.fields),
});

export const OFFROAD_CONDITIONS_GROUP = group('Event and Course', [
  field('offroad_event_section', 'Event / Race Section'),
  { ...field('offroad_terrain', 'Terrain Profile'), control: 'terrain' },
  field('offroad_terrain_notes', 'Custom Terrain Description'),
  field('offroad_ambient_temp', 'Ambient Temperature', '°F'),
  field('offroad_surface_temp', 'Track / Surface Temperature', '°F'),
]);

const generalChassis = [
  OFFROAD_CONDITIONS_GROUP,
  group('Weight and Fuel', [
    field('offroad_fuel_load', 'Fuel Load at Weigh-In', 'gal'),
    field('offroad_total_weight', 'Total Weight with Driver and Co-Driver', 'lb'),
    field('offroad_lf_weight', 'Left Front Weight', 'lb'),
    field('offroad_rf_weight', 'Right Front Weight', 'lb'),
    field('offroad_lr_weight', 'Left Rear Weight', 'lb'),
    field('offroad_rr_weight', 'Right Rear Weight', 'lb'),
    field('offroad_front_weight', 'Front Weight', 'lb'),
    field('offroad_front_pct', 'Front Weight', '%'),
    field('offroad_rear_weight', 'Rear Weight', 'lb'),
    field('offroad_rear_pct', 'Rear Weight', '%'),
    field('offroad_left_weight', 'Left Weight', 'lb'),
    field('offroad_left_pct', 'Left Weight', '%'),
    field('offroad_right_weight', 'Right Weight', 'lb'),
    field('offroad_right_pct', 'Right Weight', '%'),
    field('offroad_cross_pct', 'Cross Weight', '%'),
  ]),
  group('Dimensions', [
    field('offroad_wheelbase', 'Wheelbase', 'in'),
    field('offroad_front_track', 'Front Track Width', 'in'),
    field('offroad_rear_track', 'Rear Track Width', 'in'),
  ]),
  group('Ride Height', [
    field('offroad_front_ride_height', 'Front Skid Plate / Belly Pan Ride Height', 'in'),
    field('offroad_rear_ride_height', 'Rear Frame / Belly Pan Ride Height', 'in'),
  ]),
  group('Droop Limits', [
    field('offroad_front_strap', 'Front Limit Strap Length', 'in'),
    field('offroad_front_droop', 'Front Droop Travel', 'in'),
    field('offroad_rear_strap', 'Rear Limit Strap Length', 'in'),
    field('offroad_rear_droop', 'Rear Droop Travel', 'in'),
  ]),
];

const shocks = [
  group('Coil-Over Shock', [
    field('coil_brand', 'Manufacturer / Brand'), field('coil_model', 'Model'),
    field('coil_bore', 'Bore Diameter', 'in'), field('coil_stroke', 'Stroke', 'in'),
  ]),
  group('Spring Stack', [
    field('tender_rate', 'Tender Spring Rate', 'lb/in'), field('main_rate', 'Main Spring Rate', 'lb/in'),
    field('crossover_gap', 'Dual-Rate Crossover Gap', 'in'), field('preload_turns', 'Preload Collar Turns'),
    field('preload_threads', 'Preload Thread Measurement', 'in'),
  ]),
  group('Bypass Shock', [
    field('bypass_brand', 'Manufacturer / Brand'), field('bypass_model', 'Model'),
    field('bypass_bore', 'Bore Diameter', 'in'), field('bypass_stroke', 'Stroke', 'in'),
    field('bypass_tube_count', 'Number of Bypass Tubes'),
  ]),
];
const cornerEquipment = [
  group('Shock Nitrogen', [
    field('coil_nitrogen', 'Coil-Over Nitrogen Pressure', 'PSI'),
    field('bypass_nitrogen', 'Bypass Nitrogen Pressure', 'PSI'),
  ]),
  group('Hydraulic Bump Stop', [
    field('bump_brand', 'Manufacturer / Brand'), field('bump_stroke', 'Stroke', 'in'),
    field('bump_contact_gap', 'Contact Gap at Ride Height', 'in'), field('bump_nitrogen', 'Nitrogen Pressure', 'PSI'),
  ]),
  group('Wheels and Tires', [
    field('tire_model', 'Tire Manufacturer / Model'), field('tire_size', 'Tire Size'), field('beadlock_offset', 'Beadlock Offset'),
    field('cold_pressure', 'Cold Tire Pressure', 'PSI'), field('hot_pressure', 'Hot Tire Pressure', 'PSI'),
  ]),
];

function bypassGroups(raceClass: OffroadBetaClass, front: boolean) {
  const isClass10Front = raceClass === CLASS_10 && front;
  const compression = [
    field('compression_1', 'Tube 1 — Ride Zone'),
    field('compression_2', raceClass === CLASS_10 && !front ? 'Tube 2 — Mid-Stroke / Whoop Rhythm' : 'Tube 2 — Mid-Stroke / Whoop Zone'),
    field('compression_3', 'Tube 3 — Deep-Stroke / G-Out Zone' + (isClass10Front ? ' (optional)' : '')),
    additional('extra_compression', 'Additional Compression Tubes', 'Compression Tube', 4),
  ];
  const rebound = [
    field('rebound_1', isClass10Front ? 'Tube 1 — Ride / Droop Control' : 'Tube 1 — Ride Zone'),
    ...(isClass10Front ? [] : [field('rebound_2', 'Tube 2 — Full-Extension / Droop Zone')]),
    additional('extra_rebound', 'Additional Rebound Tubes', 'Rebound Tube', isClass10Front ? 2 : 3),
  ];
  return [group('Bypass Compression — Turns Out from Fully Closed', compression),
    group('Bypass Rebound — Turns Out from Fully Closed', rebound)];
}

const frontGeometry = group('Front Suspension Geometry', [
  field('static_camber', 'Static Camber', 'degrees'),
  field('full_bump_camber_gain', 'Camber Gain at Full Bump', 'degrees'),
  field('static_caster', 'Static Caster', 'degrees'), field('static_toe', 'Static Toe', 'in'),
  select('toe_direction', 'Toe Direction', ['In', 'Out', 'N/A']),
  field('bump_steer_sweep', 'Bump Steer Sweep Measurement', 'in'),
  field('upper_heim_shims', 'Upper Control Arm Heim Joint Shim Stack'),
  field('lower_heim_shims', 'Lower Control Arm Heim Joint Shim Stack'),
]);
const independentRear = group('Independent Rear Suspension — Boxed Trailing Arm', [
  field('rear_camber', 'Static Rear Camber at Ride Height', 'degrees'),
  field('rear_toe', 'Static Rear Toe', 'in'), select('rear_toe_direction', 'Rear Toe Direction', ['In', 'Out', 'N/A']),
  field('trailing_arm_shims', 'Trailing Arm Pivot Heim / Uniball Shim Stack'), field('axle_shaft_length', 'Axle Shaft Length', 'in'),
  field('cv_plunge_ride_height', 'CV Plunge Clearance at Ride Height', 'mm'),
  field('cv_plunge_full_bump', 'CV Plunge Clearance at Full Bump', 'mm'),
  field('cv_plunge_full_droop', 'CV Plunge Clearance at Full Droop', 'mm'),
  field('cv_angle_ride_height', 'CV Operating Angle at Ride Height (optional)', 'degrees'),
  field('cv_angle_full_bump', 'CV Operating Angle at Full Bump (optional)', 'degrees'),
  field('cv_angle_full_droop', 'CV Operating Angle at Full Droop (optional)', 'degrees'),
]);

const corners = [['lf', 'Left Front (LF)'], ['rf', 'Right Front (RF)'], ['lr', 'Left Rear (LR)'], ['rr', 'Right Rear (RR)']] as const;
function fourCorners(raceClass: OffroadBetaClass): OffroadSection {
  const sections = corners.map(([corner, title]) => {
    const front = corner.endsWith('f');
    const groups = [...shocks, ...bypassGroups(raceClass, front), ...cornerEquipment,
      ...(front ? [frontGeometry] : raceClass === CLASS_10 ? [independentRear] : [])];
    return section(corner, title, groups.map(entry => ({
      ...entry, fields: entry.fields.map(f => ({ ...f, key: 'offroad_' + corner + '_' + f.key })),
    })));
  });
  return { ...section('offroad-four-corners', 'Four Corners', []), corners: sections, fields: sections.flatMap(corner => corner.fields) };
}

const fourLink = section('offroad-four-link', 'Rear End & 4-Link Geometry', [
  group('Lower Trailing Arms', [
    field('offroad_lower_arm_length', 'Lower Trailing Arm Length, Eye-to-Eye', 'in'),
    field('offroad_lower_chassis_hole', 'Lower Link Chassis Pivot Hole'),
    field('offroad_lower_axle_hole', 'Lower Link Axle Housing Hole'),
  ]),
  group('Upper Links', [
    field('offroad_upper_link_length', 'Upper Link Length, Eye-to-Eye', 'in'),
    field('offroad_upper_chassis_hole', 'Upper Link Chassis Pivot Hole'),
    field('offroad_upper_axle_hole', 'Upper Link Axle Truss Hole'),
    field('offroad_upper_triangulation', 'Upper Link Triangulation Angle', 'degrees'),
  ]),
  group('Geometry', [
    field('offroad_anti_squat', 'Anti-Squat at Ride Height', '%'),
    field('offroad_pinion_angle', 'Pinion Angle at Ride Height', 'degrees'),
  ]),
  group('Sway Bar / Torsion Anti-Roll Bar', [
    field('offroad_rear_bar_diameter', 'Bar Diameter', 'in'), field('offroad_rear_bar_arm_length', 'Arm Length', 'in'),
    field('offroad_rear_bar_hole', 'Arm Hole Position'), field('offroad_rear_bar_preload', 'Preload'),
  ]),
]);

const masterCylinders = [
  field('offroad_front_master', 'Front Master Cylinder / Balance Bar Setting'),
  field('offroad_rear_master', 'Rear Master Cylinder / Balance Bar Setting'),
];
const brakeNotes = field('offroad_brake_notes', 'Brake Bias Notes');
const ringAndPinion = field('offroad_ring_pinion', 'Ring and Pinion Ratio');
const fuelType = field('offroad_fuel_type', 'Fuel Type');

const truckDrivetrain = section('offroad-truck-drivetrain', 'Drivetrain & Brakes', [
  group('Engine', [
    field('offroad_engine_model', 'Engine Model / Specification'), field('offroad_engine_displacement', 'Engine Displacement'),
    select('offroad_displacement_unit', 'Displacement Unit', ['ci', 'L']),
    field('offroad_restrictor_plate', 'Restrictor Plate Size (if applicable)'),
    field('offroad_ecu_fuel_map', 'ECU Fuel Map'), field('offroad_ecu_spark_map', 'ECU Spark Map'), fuelType,
  ]),
  group('Transmission', [
    field('offroad_transmission_model', 'Transmission Model'),
    field('offroad_converter_stall', 'Torque Converter Stall RPM (if applicable)'),
    field('offroad_transmission_pressure', 'Transmission Line Pressure', 'PSI'),
  ]),
  group('Rear Axle', [
    field('offroad_axle_housing', 'Rear Axle Housing Type'), ringAndPinion,
    select('offroad_differential', 'Differential Type', ['Spool', 'Locker', 'Other']),
  ]),
  group('Brakes', [...masterCylinders, brakeNotes]),
]);
const thermal = section('offroad-thermal', 'Thermal Management', [
  group('Engine Cooling', [
    field('offroad_coolant_fan_on', 'Engine Coolant Fan On Temperature', '°F'),
    field('offroad_coolant_fan_off', 'Engine Coolant Fan Off Temperature', '°F'),
  ]),
  group('Transmission Cooling', [
    field('offroad_transmission_fan_on', 'Transmission Cooler Fan On Temperature', '°F'),
    field('offroad_transmission_fan_off', 'Transmission Cooler Fan Off Temperature', '°F'),
  ]),
  group('Power Steering', [
    field('offroad_steering_cooler', 'Power Steering Cooler Status'),
    field('offroad_ram_cooler', 'Hydraulic Ram Cooler Status'),
  ]),
  group('Rear Differential Cooling', [
    field('offroad_differential_pump_on', 'Differential Cooler Pump On Temperature', '°F'),
    field('offroad_differential_pump_off', 'Differential Cooler Pump Off Temperature', '°F'),
  ]),
]);

const swayBar = (end: 'front' | 'rear', title: string) => group(title, [
  field('offroad_' + end + '_bar_diameter', 'Bar Diameter', 'in'),
  field('offroad_' + end + '_bar_hole', 'Arm Hole Position'),
  field('offroad_' + end + '_bar_preload', 'Preload'),
]);
const buggyChassis = section('offroad-sway-steering', 'Sway Bar & Steering', [
  swayBar('front', 'Front Sway Bar'), swayBar('rear', 'Rear Sway Bar'),
  group('Steering', [
    field('offroad_rack_model', 'Steering Rack Model'), field('offroad_rack_ratio', 'Steering Rack Ratio'),
    field('offroad_ram_assist_pressure', 'Hydraulic Ram Assist Pressure', 'PSI'),
    field('offroad_stop_collar_width', 'Turning Stop Collar Width', 'in'),
  ]),
]);
const buggyDrivetrain = section('offroad-buggy-drivetrain', 'Engine, Transaxle & Brakes', [
  group('Engine', [
    field('offroad_crate_engine', 'Sealed Crate Engine Type'), field('offroad_displacement_l', 'Engine Displacement', 'L'),
    field('offroad_ecu_tune', 'ECU Tune'), field('offroad_ecu_fuel_map', 'Fuel Map'), fuelType,
    field('offroad_air_filter', 'Air Filter Configuration'), field('offroad_pre_filter', 'Pre-Filter Configuration'),
  ]),
  group('Transaxle', [
    field('offroad_transaxle_model', 'Transaxle Manufacturer / Model'), ringAndPinion,
    ...['First', 'Second', 'Third', 'Fourth', 'Fifth'].map((ordinal, index) =>
      field('offroad_gear_' + (index + 1), ordinal + ' Gear Ratio')),
    field('offroad_drop_gears', 'Drop Gear Set (if equipped)'),
    additional('offroad_extra_gears', 'Additional Gear Ratios', 'Gear Ratio', 6),
  ]),
  group('CV Joints', [
    field('offroad_cv_type', 'CV Joint Type'), field('offroad_cv_spec', 'CV Joint Manufacturer / Specification'),
    field('offroad_cv_grease', 'CV Grease Specification'),
  ]),
  group('Brakes', [...masterCylinders,
    field('offroad_cutting_brake_lockout', 'Cutting / Turning Brake Lever Lockout Status'),
    field('offroad_cutting_brake_pressure', 'Cutting / Turning Brake Line Pressure', 'PSI'), brakeNotes,
  ]),
]);

function generalFor(raceClass: OffroadBetaClass) {
  const suspension = raceClass === TROPHY_TRUCK ? [group('Front Suspension', [
    select('offroad_front_suspension', 'Front Suspension Configuration', ['Independent A-Arm', 'Equal-Length I-Beam', 'Other']),
    field('offroad_front_suspension_other', 'Other Front Suspension Description'),
  ])] : [];
  return section('offroad-general', 'General Chassis', [...generalChassis, ...suspension]);
}

export const OFFROAD_SETUP_TEMPLATES = {
  [TROPHY_TRUCK]: { id: 'unlimited_trophy_truck_v1', name: 'Unlimited Trophy Truck', sections: [generalFor(TROPHY_TRUCK), fourCorners(TROPHY_TRUCK), fourLink, truckDrivetrain, thermal] },
  [CLASS_10]: { id: 'class_10_v1', name: 'Class 10', sections: [generalFor(CLASS_10), fourCorners(CLASS_10), buggyChassis, buggyDrivetrain] },
} satisfies Record<OffroadBetaClass, { id: string; name: string; sections: OffroadSection[] }>;

export function offroadSetupSections(raceClass: OffroadBetaClass): ClassSection[] {
  return OFFROAD_SETUP_TEMPLATES[raceClass].sections.flatMap(entry => entry.corners
    ? entry.corners.map(corner => ({ ...corner, id: 'offroad-' + corner.id }))
    : [entry]).map(entry => ({
    id: entry.id, title: entry.title, icon: entry.icon,
    fields: entry.fields.map(f => ({ ...f, section: entry.id, applicableClass: raceClass, applicableCategory: OFFROAD_RALLY })),
  }));
}
