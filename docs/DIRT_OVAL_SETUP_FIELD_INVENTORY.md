# Dirt oval refinement field inventory

Compared with frozen pre-change configurations from `0568dadbe8c30457058eb7c7ef1984e2a08a9abe`. Every row retains a stable machine key, label, type, unit (where dimensioned), section and applicable canonical class. All new fields are optional. This inventory includes retained previous-sheet fields even when hidden on a blank new sheet.

## Modified — `dirt_modified_v1`

Sections: General Chassis; Four Corners; Rear End / Linkage / Drivetrain. Populated historical-only values appear in Previous sheet values.

Counts: 27 original keys reused in primary sections; 7 additional original keys retained; 85 new optional fields.

### Preserved original fields and label/section placement

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| fuel | Fuel load (gal) | number | gal | modified-general | Fuel |
| cross_weight | Cross weight (%) | number | % | modified-general | Cross Weight (%) |
| front_stagger | Front stagger (in) | number | in | modified-general | Front Stagger |
| rear_stagger | Rear stagger (in) | number | in | modified-general | Rear Stagger |
| toe | Front total toe / toe-out (in / fraction) | text | in / fraction | modified-general | Toe |
| lf_shock | LF Shock brand / model / valving | text | — | modified-corners | LF Shock |
| lf_spring | LF Spring rate (lb/in) | number | lb/in | modified-corners | LF Spring (lbs) |
| lf_pressure | LF Tire pressure — cold (psi) | number | psi | modified-corners | LF Pressure (psi) |
| lf_camber | LF Camber (deg) | number | deg | modified-corners | LF Camber |
| rf_shock | RF Shock brand / model / valving | text | — | modified-corners | RF Shock |
| rf_spring | RF Spring rate (lb/in) | number | lb/in | modified-corners | RF Spring (lbs) |
| rf_pressure | RF Tire pressure — cold (psi) | number | psi | modified-corners | RF Pressure (psi) |
| rf_camber | RF Camber (deg) | number | deg | modified-corners | RF Camber |
| lr_shock | LR Shock brand / model / valving | text | — | modified-corners | LR Shock |
| lr_spring | LR Spring rate (lb/in) | number | lb/in | modified-corners | LR Spring (lbs) |
| lr_pressure | LR Tire pressure — cold (psi) | number | psi | modified-corners | LR Pressure (psi) |
| lr_tire_size | LR Tire size | text | — | modified-corners | LR Tire Size |
| rr_shock | RR Shock brand / model / valving | text | — | modified-corners | RR Shock |
| rr_spring | RR Spring rate (lb/in) | number | lb/in | modified-corners | RR Spring (lbs) |
| rr_pressure | RR Tire pressure — cold (psi) | number | psi | modified-corners | RR Pressure (psi) |
| rr_tire_size | RR Tire size | text | — | modified-corners | RR Tire Size |
| lf_caster | LF Caster (deg) | number | deg | modified-corners | LF Caster |
| rf_caster | RF Caster (deg) | number | deg | modified-corners | RF Caster |
| lr_trailing_arm | LR Lower trailing arm angle / hole (deg / hole) | text | deg / hole | modified-corners | Left Trailing Arm Angle |
| rr_trailing_arm | RR Lower trailing arm angle / hole (deg / hole) | text | deg / hole | modified-corners | Right Trailing Arm Angle |
| panhard_bar | J-Bar angle (deg) | number | deg | modified-rear | Panhard Bar Angle |
| gear_ratio | Rear-end gear ratio | text | — | modified-rear | Gear Ratio |

### New optional fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| session_track | Track | text | — | modified-general | — |
| track_condition | Track condition / surface | text | — | modified-general | — |
| event_name | Event | text | — | modified-general | — |
| session_date | Date | text | — | modified-general | — |
| session_name | Session | text | — | modified-general | — |
| ambient_temperature | Ambient temperature (°F) | number | °F | modified-general | — |
| track_temperature | Track temperature (°F) | number | °F | modified-general | — |
| total_weight | Total weight with driver (lb) | number | lb | modified-general | — |
| front_weight | Front weight (lb) | number | lb | modified-general | — |
| front_weight_pct | Front weight (%) | number | % | modified-general | — |
| rear_weight | Rear weight (lb) | number | lb | modified-general | — |
| rear_weight_pct | Rear weight (%) | number | % | modified-general | — |
| left_weight | Left weight (lb) | number | lb | modified-general | — |
| left_side_pct | Left weight (%) | number | % | modified-general | — |
| right_weight | Right weight (lb) | number | lb | modified-general | — |
| right_weight_pct | Right weight (%) | number | % | modified-general | — |
| toe_direction | Toe direction | select | — | modified-general | — |
| lf_corner_weight | LF Corner weight (lb) | number | lb | modified-corners | — |
| lf_hot_pressure | LF Tire pressure — hot (psi) | number | psi | modified-corners | — |
| lf_tire_size | LF Tire size | text | — | modified-corners | — |
| lf_tire_circumference | LF Tire circumference / rollout (in) | number | in | modified-corners | — |
| lf_temperature_inner | LF Tire temperature — inside (°F) | number | °F | modified-corners | — |
| lf_temperature_middle | LF Tire temperature — middle (°F) | number | °F | modified-corners | — |
| lf_temperature_outer | LF Tire temperature — outside (°F) | number | °F | modified-corners | — |
| lf_ride_height | LF Frame rail ride height (in) | number | in | modified-corners | — |
| rf_corner_weight | RF Corner weight (lb) | number | lb | modified-corners | — |
| rf_hot_pressure | RF Tire pressure — hot (psi) | number | psi | modified-corners | — |
| rf_tire_size | RF Tire size | text | — | modified-corners | — |
| rf_tire_circumference | RF Tire circumference / rollout (in) | number | in | modified-corners | — |
| rf_temperature_inner | RF Tire temperature — inside (°F) | number | °F | modified-corners | — |
| rf_temperature_middle | RF Tire temperature — middle (°F) | number | °F | modified-corners | — |
| rf_temperature_outer | RF Tire temperature — outside (°F) | number | °F | modified-corners | — |
| rf_ride_height | RF Frame rail ride height (in) | number | in | modified-corners | — |
| lr_corner_weight | LR Corner weight (lb) | number | lb | modified-corners | — |
| lr_hot_pressure | LR Tire pressure — hot (psi) | number | psi | modified-corners | — |
| lr_tire_circumference | LR Tire circumference / rollout (in) | number | in | modified-corners | — |
| lr_temperature_inner | LR Tire temperature — inside (°F) | number | °F | modified-corners | — |
| lr_temperature_middle | LR Tire temperature — middle (°F) | number | °F | modified-corners | — |
| lr_temperature_outer | LR Tire temperature — outside (°F) | number | °F | modified-corners | — |
| lr_camber | LR Camber (deg) | number | deg | modified-corners | — |
| lr_ride_height | LR Frame rail ride height (in) | number | in | modified-corners | — |
| rr_corner_weight | RR Corner weight (lb) | number | lb | modified-corners | — |
| rr_hot_pressure | RR Tire pressure — hot (psi) | number | psi | modified-corners | — |
| rr_tire_circumference | RR Tire circumference / rollout (in) | number | in | modified-corners | — |
| rr_temperature_inner | RR Tire temperature — inside (°F) | number | °F | modified-corners | — |
| rr_temperature_middle | RR Tire temperature — middle (°F) | number | °F | modified-corners | — |
| rr_temperature_outer | RR Tire temperature — outside (°F) | number | °F | modified-corners | — |
| rr_camber | RR Camber (deg) | number | deg | modified-corners | — |
| rr_ride_height | RR Frame rail ride height (in) | number | in | modified-corners | — |
| lf_compression | LF Compression / bump setting (clicks / valving) | text | clicks / valving | modified-corners | — |
| lf_rebound | LF Rebound setting (clicks / valving) | text | clicks / valving | modified-corners | — |
| rf_compression | RF Compression / bump setting (clicks / valving) | text | clicks / valving | modified-corners | — |
| rf_rebound | RF Rebound setting (clicks / valving) | text | clicks / valving | modified-corners | — |
| lr_compression | LR Compression / bump setting (clicks / valving) | text | clicks / valving | modified-corners | — |
| lr_rebound | LR Rebound setting (clicks / valving) | text | clicks / valving | modified-corners | — |
| rr_compression | RR Compression / bump setting (clicks / valving) | text | clicks / valving | modified-corners | — |
| rr_rebound | RR Rebound setting (clicks / valving) | text | clicks / valving | modified-corners | — |
| lf_spring_free_length | LF Spring free length (in) | number | in | modified-corners | — |
| lf_upper_control_arm_hole | LF Upper control arm mount hole | text | — | modified-corners | — |
| lf_lower_control_arm_hole | LF Lower control arm mount hole | text | — | modified-corners | — |
| lf_steering_arm_hole | LF Steering arm / Ackermann attachment hole | text | — | modified-corners | — |
| rf_spring_free_length | RF Spring free length (in) | number | in | modified-corners | — |
| rf_upper_control_arm_hole | RF Upper control arm mount hole | text | — | modified-corners | — |
| rf_lower_control_arm_hole | RF Lower control arm mount hole | text | — | modified-corners | — |
| rf_steering_arm_hole | RF Steering arm / Ackermann attachment hole | text | — | modified-corners | — |
| lr_slider_spring_rate | LR slider spring rate (lb/in) | number | lb/in | modified-corners | — |
| lr_slider_preload | LR slider preload (turns / in) | text | turns / in | modified-corners | — |
| lr_toe | LR Rear toe (in / fraction) | text | in / fraction | modified-corners | — |
| lr_birdcage_upper_hole | LR Birdcage upper bar index / mount hole | text | — | modified-corners | — |
| lr_birdcage_lower_hole | LR Birdcage lower bar index / mount hole | text | — | modified-corners | — |
| lr_upper_four_link_setting | LR Upper four-link bar angle / hole (deg / hole) | text | deg / hole | modified-corners | — |
| rr_toe | RR Rear toe (in / fraction) | text | in / fraction | modified-corners | — |
| rr_birdcage_upper_hole | RR Birdcage upper bar index / mount hole | text | — | modified-corners | — |
| rr_birdcage_lower_hole | RR Birdcage lower bar index / mount hole | text | — | modified-corners | — |
| rr_upper_four_link_setting | RR Upper four-link bar angle / hole (deg / hole) | text | deg / hole | modified-corners | — |
| rr_axle_lead_lag | RR axle lead / lag (in / reference) | text | in / reference | modified-corners | — |
| pull_bar_rate | Pull-bar spring rate / rubber puck stack (lb/in / color / count) | text | lb/in / color / count | modified-rear | — |
| pull_bar_angle | Pull-bar angle (deg) | number | deg | modified-rear | — |
| pull_bar_preload | Pull-bar preload (turns / in) | text | turns / in | modified-rear | — |
| lift_arm_shock | Lift arm / 90-10 shock brand / valving | text | — | modified-rear | — |
| panhard_chassis_height | J-Bar / Panhard chassis mount height (in) | number | in | modified-rear | — |
| panhard_pinion_height | J-Bar / Panhard pinion mount height (in) | number | in | modified-rear | — |
| transmission_gear | Transmission gear | text | — | modified-rear | — |
| brake_bias | Front brake bias (%) | number | % | modified-rear | — |
| proportioning_valve | Proportioning valve setting | text | — | modified-rear | — |

### Retained previous-sheet fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| front_ride_height | Front Ride Height | select | — | dirt_modified_v1_legacy | Front Ride Height |
| rear_ride_height | Rear Ride Height | select | — | dirt_modified_v1_legacy | Rear Ride Height |
| lf_wheel_offset | LF Wheel Offset | text | — | dirt_modified_v1_legacy | LF Wheel Offset |
| rf_wheel_offset | RF Wheel Offset | text | — | dirt_modified_v1_legacy | RF Wheel Offset |
| lr_wheel_offset | LR Wheel Offset | text | — | dirt_modified_v1_legacy | LR Wheel Offset |
| rr_wheel_offset | RR Wheel Offset | text | — | dirt_modified_v1_legacy | RR Wheel Offset |
| third_link | Third Link Angle | number | — | dirt_modified_v1_legacy | Third Link Angle |

## Sport Mod — `sport_mod_v1`

Sections: General Chassis; Four Corners; Rear Suspension / Drivetrain. Populated historical-only values appear in Previous sheet values.

Counts: 24 original keys reused in primary sections; 10 additional original keys retained; 63 new optional fields.

### Preserved original fields and label/section placement

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| cross_weight | Cross weight (%) | number | % | sport-mod-general | Cross Weight (%) |
| front_stagger | Front stagger (in) | number | in | sport-mod-general | Front Stagger |
| rear_stagger | Rear stagger (in) | number | in | sport-mod-general | Rear Stagger |
| toe | Front total toe / toe-out (in / fraction) | text | in / fraction | sport-mod-general | Toe |
| lf_shock | LF Shock brand / model / valving | text | — | sport-mod-corners | LF Shock |
| lf_spring | LF Spring rate (lb/in) | number | lb/in | sport-mod-corners | LF Spring (lbs) |
| lf_pressure | LF Tire pressure — cold (psi) | number | psi | sport-mod-corners | LF Pressure (psi) |
| rf_shock | RF Shock brand / model / valving | text | — | sport-mod-corners | RF Shock |
| rf_spring | RF Spring rate (lb/in) | number | lb/in | sport-mod-corners | RF Spring (lbs) |
| rf_pressure | RF Tire pressure — cold (psi) | number | psi | sport-mod-corners | RF Pressure (psi) |
| lr_shock | LR Shock brand / model / valving | text | — | sport-mod-corners | LR Shock |
| lr_spring | LR Spring rate (lb/in) | number | lb/in | sport-mod-corners | LR Spring (lbs) |
| lr_pressure | LR Tire pressure — cold (psi) | number | psi | sport-mod-corners | LR Pressure (psi) |
| lr_tire_size | LR Tire size | text | — | sport-mod-corners | LR Tire Size |
| rr_shock | RR Shock brand / model / valving | text | — | sport-mod-corners | RR Shock |
| rr_spring | RR Spring rate (lb/in) | number | lb/in | sport-mod-corners | RR Spring (lbs) |
| rr_pressure | RR Tire pressure — cold (psi) | number | psi | sport-mod-corners | RR Pressure (psi) |
| rr_tire_size | RR Tire size | text | — | sport-mod-corners | RR Tire Size |
| lf_camber | LF Camber (deg) | number | deg | sport-mod-corners | LF Camber |
| lf_caster | LF Caster (deg) | number | deg | sport-mod-corners | LF Caster |
| rf_camber | RF Camber (deg) | number | deg | sport-mod-corners | RF Camber |
| rf_caster | RF Caster (deg) | number | deg | sport-mod-corners | RF Caster |
| third_link | Top link angle (deg) | number | deg | sport-mod-rear | Third Link Angle |
| gear_ratio | Gear ratio | text | — | sport-mod-rear | Gear Ratio |

### New optional fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| session_track | Track | text | — | sport-mod-general | — |
| track_condition | Track condition / surface | text | — | sport-mod-general | — |
| event_name | Event | text | — | sport-mod-general | — |
| session_date | Date | text | — | sport-mod-general | — |
| session_name | Session | text | — | sport-mod-general | — |
| total_weight | Total weight with driver (lb) | number | lb | sport-mod-general | — |
| front_weight | Front weight (lb) | number | lb | sport-mod-general | — |
| front_weight_pct | Front weight (%) | number | % | sport-mod-general | — |
| rear_weight | Rear weight (lb) | number | lb | sport-mod-general | — |
| rear_weight_pct | Rear weight (%) | number | % | sport-mod-general | — |
| left_weight | Left weight (lb) | number | lb | sport-mod-general | — |
| left_side_pct | Left weight (%) | number | % | sport-mod-general | — |
| right_weight | Right weight (lb) | number | lb | sport-mod-general | — |
| right_weight_pct | Right weight (%) | number | % | sport-mod-general | — |
| minimum_class_weight | Minimum class weight (lb) | number | lb | sport-mod-general | — |
| nose_height | Nose height (in) | number | in | sport-mod-general | — |
| spoiler_height | Spoiler height (in) | number | in | sport-mod-general | — |
| toe_direction | Toe direction | select | — | sport-mod-general | — |
| lf_corner_weight | LF Corner weight (lb) | number | lb | sport-mod-corners | — |
| lf_hot_pressure | LF Tire pressure — hot (psi) | number | psi | sport-mod-corners | — |
| lf_tire_size | LF Tire size | text | — | sport-mod-corners | — |
| lf_temperature_inner | LF Tire temperature — inside (°F) | number | °F | sport-mod-corners | — |
| lf_temperature_middle | LF Tire temperature — middle (°F) | number | °F | sport-mod-corners | — |
| lf_temperature_outer | LF Tire temperature — outside (°F) | number | °F | sport-mod-corners | — |
| lf_ride_height | LF Ride height (in) | number | in | sport-mod-corners | — |
| rf_corner_weight | RF Corner weight (lb) | number | lb | sport-mod-corners | — |
| rf_hot_pressure | RF Tire pressure — hot (psi) | number | psi | sport-mod-corners | — |
| rf_tire_size | RF Tire size | text | — | sport-mod-corners | — |
| rf_temperature_inner | RF Tire temperature — inside (°F) | number | °F | sport-mod-corners | — |
| rf_temperature_middle | RF Tire temperature — middle (°F) | number | °F | sport-mod-corners | — |
| rf_temperature_outer | RF Tire temperature — outside (°F) | number | °F | sport-mod-corners | — |
| rf_ride_height | RF Ride height (in) | number | in | sport-mod-corners | — |
| lr_corner_weight | LR Corner weight (lb) | number | lb | sport-mod-corners | — |
| lr_hot_pressure | LR Tire pressure — hot (psi) | number | psi | sport-mod-corners | — |
| lr_temperature_inner | LR Tire temperature — inside (°F) | number | °F | sport-mod-corners | — |
| lr_temperature_middle | LR Tire temperature — middle (°F) | number | °F | sport-mod-corners | — |
| lr_temperature_outer | LR Tire temperature — outside (°F) | number | °F | sport-mod-corners | — |
| lr_ride_height | LR Ride height (in) | number | in | sport-mod-corners | — |
| rr_corner_weight | RR Corner weight (lb) | number | lb | sport-mod-corners | — |
| rr_hot_pressure | RR Tire pressure — hot (psi) | number | psi | sport-mod-corners | — |
| rr_temperature_inner | RR Tire temperature — inside (°F) | number | °F | sport-mod-corners | — |
| rr_temperature_middle | RR Tire temperature — middle (°F) | number | °F | sport-mod-corners | — |
| rr_temperature_outer | RR Tire temperature — outside (°F) | number | °F | sport-mod-corners | — |
| rr_ride_height | RR Ride height (in) | number | in | sport-mod-corners | — |
| lf_tire_compound | LF Tire compound | text | — | sport-mod-corners | — |
| lf_spindle_type | LF Spindle type | text | — | sport-mod-corners | — |
| lf_spindle_height | LF Spindle height (in) | number | in | sport-mod-corners | — |
| rf_tire_compound | RF Tire compound | text | — | sport-mod-corners | — |
| rf_spindle_type | RF Spindle type | text | — | sport-mod-corners | — |
| rf_spindle_height | RF Spindle height (in) | number | in | sport-mod-corners | — |
| lr_tire_circumference | LR Tire circumference / rollout (in) | number | in | sport-mod-corners | — |
| lr_trailing_arm_frame_hole | LR Control / trailing arm frame hole | text | — | sport-mod-corners | — |
| lr_trailing_arm_axle_hole | LR Control / trailing arm axle hole | text | — | sport-mod-corners | — |
| rr_tire_circumference | RR Tire circumference / rollout (in) | number | in | sport-mod-corners | — |
| rr_trailing_arm_frame_hole | RR Control / trailing arm frame hole | text | — | sport-mod-corners | — |
| rr_trailing_arm_axle_hole | RR Control / trailing arm axle hole | text | — | sport-mod-corners | — |
| top_link_length | Top link length (in) | number | in | sport-mod-rear | — |
| top_link_chassis_hole | Top link chassis-side mount hole | text | — | sport-mod-rear | — |
| top_link_axle_hole | Top link axle-side mount hole | text | — | sport-mod-rear | — |
| panhard_frame_height | Panhard bar frame height (in) | number | in | sport-mod-rear | — |
| panhard_axle_height | Panhard bar axle height (in) | number | in | sport-mod-rear | — |
| transmission_gear | Transmission gear (if applicable) | text | — | sport-mod-rear | — |
| brake_bias | Front brake bias (%) | number | % | sport-mod-rear | — |

### Retained previous-sheet fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| front_ride_height | Front Ride Height | select | — | sport_mod_v1_legacy | Front Ride Height |
| rear_ride_height | Rear Ride Height | select | — | sport_mod_v1_legacy | Rear Ride Height |
| lf_wheel_offset | LF Wheel Offset | text | — | sport_mod_v1_legacy | LF Wheel Offset |
| rf_wheel_offset | RF Wheel Offset | text | — | sport_mod_v1_legacy | RF Wheel Offset |
| lr_wheel_offset | LR Wheel Offset | text | — | sport_mod_v1_legacy | LR Wheel Offset |
| rr_wheel_offset | RR Wheel Offset | text | — | sport_mod_v1_legacy | RR Wheel Offset |
| lr_trailing_arm | Left Trailing Arm Angle | number | — | sport_mod_v1_legacy | Left Trailing Arm Angle |
| rr_trailing_arm | Right Trailing Arm Angle | number | — | sport_mod_v1_legacy | Right Trailing Arm Angle |
| panhard_bar | Panhard Bar Angle | text | — | sport_mod_v1_legacy | Panhard Bar Angle |
| fuel | Fuel | text | — | sport_mod_v1_legacy | Fuel |

## Pure Stock — `pure_stock_v1`

Sections: General Chassis; Four Corners; Drivetrain / Rear End. Populated historical-only values appear in Previous sheet values.

Counts: 40 original keys reused in primary sections; 39 additional original keys retained; 38 new optional fields.

### Preserved original fields and label/section placement

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| sc_track | Track | text | — | pure-stock-general | Track |
| sc_date | Date | text | — | pure-stock-general | Date |
| total_weight | Total weight with driver (lb) | number | lb | pure-stock-general | Total Weight |
| front_weight | Front weight (lb) | text | lb | pure-stock-general | Front Weight (lbs / %) |
| rear_weight | Rear weight (lb) | text | lb | pure-stock-general | Rear Weight (lbs / %) |
| left_weight | Left weight (lb) | text | lb | pure-stock-general | Left Weight (lbs / %) |
| cross_weight | Cross weight (%) | number | % | pure-stock-general | Cross Weight (%) |
| front_stagger | Front stagger (in) | number | in | pure-stock-general | Front Stagger |
| rear_stagger | Rear stagger (in) | number | in | pure-stock-general | Rear Stagger |
| toe_out | Front total toe / toe-out (in / fraction) | text | in / fraction | pure-stock-general | Toe Out |
| lf_shock_brand | LF Shock brand | text | — | pure-stock-corners | LF Shock Brand |
| lf_spring_rate | LF Spring rate (lb/in) | number | lb/in | pure-stock-corners | LF Spring Rate |
| lf_weight | LF Corner weight (lb) | number | lb | pure-stock-corners | LF Weight |
| lf_air_pressure | LF Tire pressure — cold (psi) | number | psi | pure-stock-corners | LF Air Pressure |
| lf_tire_size | LF Tire size | text | — | pure-stock-corners | LF Tire Size |
| lf_ride_height | LF Frame ride height (in) | number | in | pure-stock-corners | LF Ride Height |
| rf_shock_brand | RF Shock brand | text | — | pure-stock-corners | RF Shock Brand |
| rf_spring_rate | RF Spring rate (lb/in) | number | lb/in | pure-stock-corners | RF Spring Rate |
| rf_weight | RF Corner weight (lb) | number | lb | pure-stock-corners | RF Weight |
| rf_air_pressure | RF Tire pressure — cold (psi) | number | psi | pure-stock-corners | RF Air Pressure |
| rf_tire_size | RF Tire size | text | — | pure-stock-corners | RF Tire Size |
| rf_ride_height | RF Frame ride height (in) | number | in | pure-stock-corners | RF Ride Height |
| lr_shock_brand | LR Shock brand | text | — | pure-stock-corners | LR Shock Brand |
| lr_spring_rate | LR Spring rate (lb/in) | number | lb/in | pure-stock-corners | LR Spring Rate |
| lr_weight | LR Corner weight (lb) | number | lb | pure-stock-corners | LR Weight |
| lr_air_pressure | LR Tire pressure — cold (psi) | number | psi | pure-stock-corners | LR Air Pressure |
| lr_tire_size | LR Tire size | text | — | pure-stock-corners | LR Tire Size |
| lr_ride_height | LR Frame ride height (in) | number | in | pure-stock-corners | LR Ride Height |
| rr_shock_brand | RR Shock brand | text | — | pure-stock-corners | RR Shock Brand |
| rr_spring_rate | RR Spring rate (lb/in) | number | lb/in | pure-stock-corners | RR Spring Rate |
| rr_weight | RR Corner weight (lb) | number | lb | pure-stock-corners | RR Weight |
| rr_air_pressure | RR Tire pressure — cold (psi) | number | psi | pure-stock-corners | RR Air Pressure |
| rr_tire_size | RR Tire size | text | — | pure-stock-corners | RR Tire Size |
| rr_ride_height | RR Frame ride height (in) | number | in | pure-stock-corners | RR Ride Height |
| lf_camber | LF Camber (deg) | number | deg | pure-stock-corners | LF Camber |
| lf_caster | LF Caster (deg) | number | deg | pure-stock-corners | LF Caster |
| rf_camber | RF Camber (deg) | number | deg | pure-stock-corners | RF Camber |
| rf_caster | RF Caster (deg) | number | deg | pure-stock-corners | RF Caster |
| pinion_angle | Pinion angle (deg) | number | deg | pure-stock-drive | Pinion Angle |
| gear_ratio | Rear-end gear ratio | text | — | pure-stock-drive | Gear Ratio |

### New optional fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| track_condition | Track condition / surface | text | — | pure-stock-general | — |
| session_name | Session | text | — | pure-stock-general | — |
| front_weight_pct | Front weight (%) | number | % | pure-stock-general | — |
| rear_weight_pct | Rear weight (%) | number | % | pure-stock-general | — |
| left_side_pct | Left weight (%) | number | % | pure-stock-general | — |
| right_weight | Right weight (lb) | number | lb | pure-stock-general | — |
| right_weight_pct | Right weight (%) | number | % | pure-stock-general | — |
| front_bump_clearance | Front bump-stop clearance (in) | number | in | pure-stock-general | — |
| lf_shock_part_number | LF Shock part number / rule specification | text | — | pure-stock-corners | — |
| lf_hot_pressure | LF Tire pressure — hot (psi) | number | psi | pure-stock-corners | — |
| lf_tire_circumference | LF Tire circumference / rollout (in) | number | in | pure-stock-corners | — |
| lf_temperature_inner | LF Tire temperature — inside (°F) | number | °F | pure-stock-corners | — |
| lf_temperature_middle | LF Tire temperature — middle (°F) | number | °F | pure-stock-corners | — |
| lf_temperature_outer | LF Tire temperature — outside (°F) | number | °F | pure-stock-corners | — |
| rf_shock_part_number | RF Shock part number / rule specification | text | — | pure-stock-corners | — |
| rf_hot_pressure | RF Tire pressure — hot (psi) | number | psi | pure-stock-corners | — |
| rf_tire_circumference | RF Tire circumference / rollout (in) | number | in | pure-stock-corners | — |
| rf_temperature_inner | RF Tire temperature — inside (°F) | number | °F | pure-stock-corners | — |
| rf_temperature_middle | RF Tire temperature — middle (°F) | number | °F | pure-stock-corners | — |
| rf_temperature_outer | RF Tire temperature — outside (°F) | number | °F | pure-stock-corners | — |
| lr_shock_part_number | LR Shock part number / rule specification | text | — | pure-stock-corners | — |
| lr_hot_pressure | LR Tire pressure — hot (psi) | number | psi | pure-stock-corners | — |
| lr_tire_circumference | LR Tire circumference / rollout (in) | number | in | pure-stock-corners | — |
| lr_temperature_inner | LR Tire temperature — inside (°F) | number | °F | pure-stock-corners | — |
| lr_temperature_middle | LR Tire temperature — middle (°F) | number | °F | pure-stock-corners | — |
| lr_temperature_outer | LR Tire temperature — outside (°F) | number | °F | pure-stock-corners | — |
| rr_shock_part_number | RR Shock part number / rule specification | text | — | pure-stock-corners | — |
| rr_hot_pressure | RR Tire pressure — hot (psi) | number | psi | pure-stock-corners | — |
| rr_tire_circumference | RR Tire circumference / rollout (in) | number | in | pure-stock-corners | — |
| rr_temperature_inner | RR Tire temperature — inside (°F) | number | °F | pure-stock-corners | — |
| rr_temperature_middle | RR Tire temperature — middle (°F) | number | °F | pure-stock-corners | — |
| rr_temperature_outer | RR Tire temperature — outside (°F) | number | °F | pure-stock-corners | — |
| lr_upper_trailing_arm_bushing | LR Upper trailing arm bushing type | text | — | pure-stock-corners | — |
| lr_lower_trailing_arm_bushing | LR Lower trailing arm bushing type | text | — | pure-stock-corners | — |
| rr_upper_trailing_arm_bushing | RR Upper trailing arm bushing type | text | — | pure-stock-corners | — |
| rr_lower_trailing_arm_bushing | RR Lower trailing arm bushing type | text | — | pure-stock-corners | — |
| differential_type | Differential type | text | — | pure-stock-drive | — |
| brake_bias_adjuster | Brake bias adjuster setting (turns / position) | text | turns / position | pure-stock-drive | — |

### Retained previous-sheet fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| sc_car | Car | text | — | pure_stock_v1_legacy | Car |
| nose_height | Nose Height | text | — | pure_stock_v1_legacy | Nose Height |
| ackerman | Ackerman | text | — | pure_stock_v1_legacy | Ackerman |
| lf_compression | LF Compression | text | — | pure_stock_v1_legacy | LF Compression |
| lf_rebound | LF Rebound | text | — | pure_stock_v1_legacy | LF Rebound |
| lf_piston | LF Piston | text | — | pure_stock_v1_legacy | LF Piston |
| lf_tire_temps | LF Tire Temps | text | — | pure_stock_v1_legacy | LF Tire Temps |
| lf_a_arm_length | LF A-Arm Length | text | — | pure_stock_v1_legacy | LF A-Arm Length |
| lf_bump | LF Bump | text | — | pure_stock_v1_legacy | LF Bump |
| lf_spindle | LF Spindle | text | — | pure_stock_v1_legacy | LF Spindle |
| rf_compression | RF Compression | text | — | pure_stock_v1_legacy | RF Compression |
| rf_rebound | RF Rebound | text | — | pure_stock_v1_legacy | RF Rebound |
| rf_piston | RF Piston | text | — | pure_stock_v1_legacy | RF Piston |
| rf_tire_temps | RF Tire Temps | text | — | pure_stock_v1_legacy | RF Tire Temps |
| rf_a_arm_length | RF A-Arm Length | text | — | pure_stock_v1_legacy | RF A-Arm Length |
| rf_bump | RF Bump | text | — | pure_stock_v1_legacy | RF Bump |
| rf_spindle | RF Spindle | text | — | pure_stock_v1_legacy | RF Spindle |
| lr_compression | LR Compression | text | — | pure_stock_v1_legacy | LR Compression |
| lr_rebound | LR Rebound | text | — | pure_stock_v1_legacy | LR Rebound |
| lr_piston | LR Piston | text | — | pure_stock_v1_legacy | LR Piston |
| lr_trailing_arm_angle | LR Trailing Arm Angle | text | — | pure_stock_v1_legacy | LR Trailing Arm Angle |
| lr_track_bar | LR Track Bar | text | — | pure_stock_v1_legacy | LR Track Bar |
| lr_rear_mount_hole | LR Rear Mount Hole | text | — | pure_stock_v1_legacy | LR Rear Mount Hole |
| lr_tire_temps | LR Tire Temps | text | — | pure_stock_v1_legacy | LR Tire Temps |
| lr_lead | LR Lead | text | — | pure_stock_v1_legacy | LR Lead |
| lr_quarter_height | LR Quarter Height | text | — | pure_stock_v1_legacy | LR Quarter Height |
| rr_compression | RR Compression | text | — | pure_stock_v1_legacy | RR Compression |
| rr_rebound | RR Rebound | text | — | pure_stock_v1_legacy | RR Rebound |
| rr_piston | RR Piston | text | — | pure_stock_v1_legacy | RR Piston |
| rr_trailing_arm_angle | RR Trailing Arm Angle | text | — | pure_stock_v1_legacy | RR Trailing Arm Angle |
| rr_track_bar | RR Track Bar | text | — | pure_stock_v1_legacy | RR Track Bar |
| rr_rear_mount_hole | RR Rear Mount Hole | text | — | pure_stock_v1_legacy | RR Rear Mount Hole |
| rr_tire_temps | RR Tire Temps | text | — | pure_stock_v1_legacy | RR Tire Temps |
| rr_lead | RR Lead | text | — | pure_stock_v1_legacy | RR Lead |
| rr_quarter_height | RR Quarter Height | text | — | pure_stock_v1_legacy | RR Quarter Height |
| top_link_front_height | Top Link Front Height | text | — | pure_stock_v1_legacy | Top Link Front Height |
| top_link_rear_height | Top Link Rear Height | text | — | pure_stock_v1_legacy | Top Link Rear Height |
| top_link_angle | Top Link Angle | text | — | pure_stock_v1_legacy | Top Link Angle |
| spoiler_angle | Spoiler Angle | text | — | pure_stock_v1_legacy | Spoiler Angle |

## Sport Compact — `sport_compact_v1`

Sections: General Chassis; Four Corners; Drivetrain / Differential. Populated historical-only values appear in Previous sheet values.

Counts: 16 original keys reused in primary sections; 6 additional original keys retained; 59 new optional fields.

### Preserved original fields and label/section placement

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| drive_type | Drivetrain layout (optional) | select | — | sport-compact-general | Drive Type |
| cross_weight | Cross weight (%) | number | % | sport-compact-general | Cross Weight (%) |
| toe | Front total toe / toe-out (in / fraction) | text | in / fraction | sport-compact-general | Toe |
| lf_shock | LF Strut / shock brand / specification | text | — | sport-compact-corners | LF Shock |
| lf_spring | LF Spring rate (lb/in) | number | lb/in | sport-compact-corners | LF Spring (lbs) |
| lf_pressure | LF Tire pressure — cold (psi) | number | psi | sport-compact-corners | LF Pressure (psi) |
| rf_shock | RF Strut / shock brand / specification | text | — | sport-compact-corners | RF Shock |
| rf_spring | RF Spring rate (lb/in) | number | lb/in | sport-compact-corners | RF Spring (lbs) |
| rf_pressure | RF Tire pressure — cold (psi) | number | psi | sport-compact-corners | RF Pressure (psi) |
| lr_shock | LR Strut / shock brand / specification | text | — | sport-compact-corners | LR Shock |
| lr_pressure | LR Tire pressure — cold (psi) | number | psi | sport-compact-corners | LR Pressure (psi) |
| lr_tire_size | LR Tire size | text | — | sport-compact-corners | LR Tire Size |
| rr_shock | RR Strut / shock brand / specification | text | — | sport-compact-corners | RR Shock |
| rr_pressure | RR Tire pressure — cold (psi) | number | psi | sport-compact-corners | RR Pressure (psi) |
| rr_tire_size | RR Tire size | text | — | sport-compact-corners | RR Tire Size |
| gear_ratio | Final drive ratio | text | — | sport-compact-drive | Gear Ratio |

### New optional fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| session_track | Track | text | — | sport-compact-general | — |
| track_condition | Track condition / surface | text | — | sport-compact-general | — |
| session_date | Date | text | — | sport-compact-general | — |
| session_name | Session | text | — | sport-compact-general | — |
| car_make | Car make | text | — | sport-compact-general | — |
| car_model | Car model | text | — | sport-compact-general | — |
| total_weight | Total weight with driver (lb) | number | lb | sport-compact-general | — |
| front_weight | Front weight (lb) | number | lb | sport-compact-general | — |
| front_weight_pct | Front weight (%) | number | % | sport-compact-general | — |
| rear_weight | Rear weight (lb) | number | lb | sport-compact-general | — |
| rear_weight_pct | Rear weight (%) | number | % | sport-compact-general | — |
| left_weight | Left weight (lb) | number | lb | sport-compact-general | — |
| left_side_pct | Left weight (%) | number | % | sport-compact-general | — |
| right_weight | Right weight (lb) | number | lb | sport-compact-general | — |
| right_weight_pct | Right weight (%) | number | % | sport-compact-general | — |
| strut_tower_distance | Front strut tower distance (in) | number | in | sport-compact-general | — |
| front_stagger | Front stagger (in) | number | in | sport-compact-general | — |
| rear_stagger | Rear stagger (in) | number | in | sport-compact-general | — |
| toe_direction | Toe direction | select | — | sport-compact-general | — |
| rear_toe | Rear total toe (+ out / − in) (in / fraction) | text | in / fraction | sport-compact-general | — |
| lf_corner_weight | LF Corner weight (lb) | number | lb | sport-compact-corners | — |
| lf_camber | LF Camber (deg) | number | deg | sport-compact-corners | — |
| lf_hot_pressure | LF Tire pressure — hot (psi) | number | psi | sport-compact-corners | — |
| lf_tire_size | LF Tire size | text | — | sport-compact-corners | — |
| lf_temperature_inner | LF Tire temperature — inside (°F) | number | °F | sport-compact-corners | — |
| lf_temperature_middle | LF Tire temperature — middle (°F) | number | °F | sport-compact-corners | — |
| lf_temperature_outer | LF Tire temperature — outside (°F) | number | °F | sport-compact-corners | — |
| lf_tread_type | LF Tread type | text | — | sport-compact-corners | — |
| lf_ride_height | LF Ride height (in) | number | in | sport-compact-corners | — |
| rf_corner_weight | RF Corner weight (lb) | number | lb | sport-compact-corners | — |
| rf_camber | RF Camber (deg) | number | deg | sport-compact-corners | — |
| rf_hot_pressure | RF Tire pressure — hot (psi) | number | psi | sport-compact-corners | — |
| rf_tire_size | RF Tire size | text | — | sport-compact-corners | — |
| rf_temperature_inner | RF Tire temperature — inside (°F) | number | °F | sport-compact-corners | — |
| rf_temperature_middle | RF Tire temperature — middle (°F) | number | °F | sport-compact-corners | — |
| rf_temperature_outer | RF Tire temperature — outside (°F) | number | °F | sport-compact-corners | — |
| rf_tread_type | RF Tread type | text | — | sport-compact-corners | — |
| rf_ride_height | RF Ride height (in) | number | in | sport-compact-corners | — |
| lr_spring | LR Spring rate (lb/in) | number | lb/in | sport-compact-corners | — |
| lr_corner_weight | LR Corner weight (lb) | number | lb | sport-compact-corners | — |
| lr_camber | LR Camber (deg) | number | deg | sport-compact-corners | — |
| lr_hot_pressure | LR Tire pressure — hot (psi) | number | psi | sport-compact-corners | — |
| lr_temperature_inner | LR Tire temperature — inside (°F) | number | °F | sport-compact-corners | — |
| lr_temperature_middle | LR Tire temperature — middle (°F) | number | °F | sport-compact-corners | — |
| lr_temperature_outer | LR Tire temperature — outside (°F) | number | °F | sport-compact-corners | — |
| lr_tread_type | LR Tread type | text | — | sport-compact-corners | — |
| lr_ride_height | LR Ride height (in) | number | in | sport-compact-corners | — |
| rr_spring | RR Spring rate (lb/in) | number | lb/in | sport-compact-corners | — |
| rr_corner_weight | RR Corner weight (lb) | number | lb | sport-compact-corners | — |
| rr_camber | RR Camber (deg) | number | deg | sport-compact-corners | — |
| rr_hot_pressure | RR Tire pressure — hot (psi) | number | psi | sport-compact-corners | — |
| rr_temperature_inner | RR Tire temperature — inside (°F) | number | °F | sport-compact-corners | — |
| rr_temperature_middle | RR Tire temperature — middle (°F) | number | °F | sport-compact-corners | — |
| rr_temperature_outer | RR Tire temperature — outside (°F) | number | °F | sport-compact-corners | — |
| rr_tread_type | RR Tread type | text | — | sport-compact-corners | — |
| rr_ride_height | RR Ride height (in) | number | in | sport-compact-corners | — |
| transmission_type | Transmission type | text | — | sport-compact-drive | — |
| differential_type | Differential type | text | — | sport-compact-drive | — |
| brake_bias | Front brake bias setting (% / position) | text | % / position | sport-compact-drive | — |

### Retained previous-sheet fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| front_ride_height | Front Ride Height | select | — | sport_compact_v1_legacy | Front Ride Height |
| rear_ride_height | Rear Ride Height | select | — | sport_compact_v1_legacy | Rear Ride Height |
| stagger | Stagger | number | — | sport_compact_v1_legacy | Stagger |
| panhard_bar | Panhard Bar | text | — | sport_compact_v1_legacy | Panhard Bar |
| tire_brand | Tire Brand/Model | text | — | sport_compact_v1_legacy | Tire Brand/Model |
| sway_bar | Sway Bar | select | — | sport_compact_v1_legacy | Sway Bar |

## Midgets — `dirt_midget_v1`

Sections: General Chassis; Four Corners; Rear Geometry / Drivetrain. Populated historical-only values appear in Previous sheet values.

Counts: 24 original keys reused in primary sections; 16 additional original keys retained; 55 new optional fields.

### Preserved original fields and label/section placement

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| total_weight | Total weight with driver (lb) | number | lb | midget-general | Total Weight (lbs) |
| rear_weight_pct | Rear weight (%) | number | % | midget-general | Rear Weight % |
| left_side_pct | Left weight (%) | number | % | midget-general | Left Side % |
| cross_weight | Cross weight (%) | number | % | midget-general | Cross Weight (%) |
| front_ride_height | Front frame ride height (in) | number | in | midget-general | Front Ride Height |
| rear_ride_height | Rear frame ride height (in) | number | in | midget-general | Rear Ride Height |
| toe | Front total toe / toe-out (in / fraction) | text | in / fraction | midget-general | Toe |
| lf_shock | LF Shock brand / model / valving | text | — | midget-corners | LF Shock |
| lf_spring | LF Torsion bar size / rate or spring rate (diameter / rate (specify)) | text | diameter / rate (specify) | midget-corners | LF Spring (lbs) |
| lf_pressure | LF Tire pressure — cold (psi) | number | psi | midget-corners | LF Pressure (psi) |
| rf_shock | RF Shock brand / model / valving | text | — | midget-corners | RF Shock |
| rf_spring | RF Torsion bar size / rate or spring rate (diameter / rate (specify)) | text | diameter / rate (specify) | midget-corners | RF Spring (lbs) |
| rf_pressure | RF Tire pressure — cold (psi) | number | psi | midget-corners | RF Pressure (psi) |
| lr_shock | LR Shock brand / model / valving | text | — | midget-corners | LR Shock |
| lr_spring | LR Torsion bar size / rate or spring rate (diameter / rate (specify)) | text | diameter / rate (specify) | midget-corners | LR Spring (lbs) |
| lr_pressure | LR Tire pressure — cold (psi) | number | psi | midget-corners | LR Pressure (psi) |
| rr_shock | RR Shock brand / model / valving | text | — | midget-corners | RR Shock |
| rr_spring | RR Torsion bar size / rate or spring rate (diameter / rate (specify)) | text | diameter / rate (specify) | midget-corners | RR Spring (lbs) |
| rr_pressure | RR Tire pressure — cold (psi) | number | psi | midget-corners | RR Pressure (psi) |
| lf_camber | LF Camber (deg) | number | deg | midget-corners | LF Camber |
| lf_caster | LF Caster (deg) | number | deg | midget-corners | LF Caster |
| rf_camber | RF Camber (deg) | number | deg | midget-corners | RF Camber |
| rf_caster | RF Caster (deg) | number | deg | midget-corners | RF Caster |
| gear_ratio | Rear-end ring & pinion ratio | text | — | midget-drive | Gear Ratio |

### New optional fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| session_track | Track | text | — | midget-general | — |
| track_condition | Track condition / surface | text | — | midget-general | — |
| event_name | Event | text | — | midget-general | — |
| session_date | Date | text | — | midget-general | — |
| session_name | Session | text | — | midget-general | — |
| engine_specification | Engine specification | text | — | midget-general | — |
| rear_weight | Rear weight (lb) | number | lb | midget-general | — |
| left_weight | Left weight (lb) | number | lb | midget-general | — |
| front_stagger | Front stagger (in) | number | in | midget-general | — |
| rear_stagger | Rear stagger (in) | number | in | midget-general | — |
| front_axle_width | Front axle width (in) | number | in | midget-general | — |
| front_axle_offset | Front axle offset (in / reference) | text | in / reference | midget-general | — |
| rear_axle_width | Rear axle width (in) | number | in | midget-general | — |
| rear_axle_offset | Rear axle offset (in / reference) | text | in / reference | midget-general | — |
| toe_direction | Toe direction | select | — | midget-general | — |
| lf_corner_weight | LF Corner weight (lb) | number | lb | midget-corners | — |
| lf_hot_pressure | LF Tire pressure — hot (psi) | number | psi | midget-corners | — |
| lf_tire_circumference | LF Tire circumference / rollout (in) | number | in | midget-corners | — |
| lf_temperature_inner | LF Tire temperature — inside (°F) | number | °F | midget-corners | — |
| lf_temperature_middle | LF Tire temperature — middle (°F) | number | °F | midget-corners | — |
| lf_temperature_outer | LF Tire temperature — outside (°F) | number | °F | midget-corners | — |
| rf_corner_weight | RF Corner weight (lb) | number | lb | midget-corners | — |
| rf_hot_pressure | RF Tire pressure — hot (psi) | number | psi | midget-corners | — |
| rf_tire_circumference | RF Tire circumference / rollout (in) | number | in | midget-corners | — |
| rf_temperature_inner | RF Tire temperature — inside (°F) | number | °F | midget-corners | — |
| rf_temperature_middle | RF Tire temperature — middle (°F) | number | °F | midget-corners | — |
| rf_temperature_outer | RF Tire temperature — outside (°F) | number | °F | midget-corners | — |
| lr_corner_weight | LR Corner weight (lb) | number | lb | midget-corners | — |
| lr_hot_pressure | LR Tire pressure — hot (psi) | number | psi | midget-corners | — |
| lr_tire_circumference | LR Tire circumference / rollout (in) | number | in | midget-corners | — |
| lr_temperature_inner | LR Tire temperature — inside (°F) | number | °F | midget-corners | — |
| lr_temperature_middle | LR Tire temperature — middle (°F) | number | °F | midget-corners | — |
| lr_temperature_outer | LR Tire temperature — outside (°F) | number | °F | midget-corners | — |
| rr_corner_weight | RR Corner weight (lb) | number | lb | midget-corners | — |
| rr_hot_pressure | RR Tire pressure — hot (psi) | number | psi | midget-corners | — |
| rr_tire_circumference | RR Tire circumference / rollout (in) | number | in | midget-corners | — |
| rr_temperature_inner | RR Tire temperature — inside (°F) | number | °F | midget-corners | — |
| rr_temperature_middle | RR Tire temperature — middle (°F) | number | °F | midget-corners | — |
| rr_temperature_outer | RR Tire temperature — outside (°F) | number | °F | midget-corners | — |
| lf_torsion_arm_length | LF Torsion arm length (in) | number | in | midget-corners | — |
| lf_radius_rod_holes | LF Radius rod mounting holes | text | — | midget-corners | — |
| rf_torsion_arm_length | RF Torsion arm length (in) | number | in | midget-corners | — |
| rf_radius_rod_holes | RF Radius rod mounting holes | text | — | midget-corners | — |
| lr_torsion_stop | LR Torsion bar stop adjustment (turns / height) | text | turns / height | midget-corners | — |
| lr_birdcage_upper_hole | LR Birdcage upper bar index / mount hole | text | — | midget-corners | — |
| lr_birdcage_lower_hole | LR Birdcage lower bar index / mount hole | text | — | midget-corners | — |
| rr_torsion_stop | RR Torsion bar stop adjustment (turns / height) | text | turns / height | midget-corners | — |
| rr_birdcage_upper_hole | RR Birdcage upper bar index / mount hole | text | — | midget-corners | — |
| rr_birdcage_lower_hole | RR Birdcage lower bar index / mount hole | text | — | midget-corners | — |
| jacobs_ladder_strap | Jacob’s ladder strap length (in / reference) | text | in / reference | midget-drive | — |
| jacobs_ladder_mount | Jacob’s ladder chassis height / hole (in / hole) | text | in / hole | midget-drive | — |
| rear_axle_alignment | Rear axle alignment / lead (in / reference) | text | in / reference | midget-drive | — |
| gearbox_ratio | In / Out gearbox ratio | text | — | midget-drive | — |
| drop_gears | Drop gears (tooth pair / code) | text | tooth pair / code | midget-drive | — |
| brake_bias_adjuster | Brake bias adjuster position | text | — | midget-drive | — |

### Retained previous-sheet fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| stagger | Stagger | number | — | dirt_midget_v1_legacy | Stagger |
| lf_wheel_offset | LF Wheel Offset | text | — | dirt_midget_v1_legacy | LF Wheel Offset |
| rf_wheel_offset | RF Wheel Offset | text | — | dirt_midget_v1_legacy | RF Wheel Offset |
| lr_tire_size | LR Tire Size | text | — | dirt_midget_v1_legacy | LR Tire Size |
| lr_wheel_offset | LR Wheel Offset | text | — | dirt_midget_v1_legacy | LR Wheel Offset |
| rr_tire_size | RR Tire Size | text | — | dirt_midget_v1_legacy | RR Tire Size |
| rr_wheel_offset | RR Wheel Offset | text | — | dirt_midget_v1_legacy | RR Wheel Offset |
| lr_trailing_arm | LR Trailing Arm | number | — | dirt_midget_v1_legacy | LR Trailing Arm |
| rr_trailing_arm | RR Trailing Arm | number | — | dirt_midget_v1_legacy | RR Trailing Arm |
| third_link | Third Link | number | — | dirt_midget_v1_legacy | Third Link |
| panhard_bar | Panhard Bar | text | — | dirt_midget_v1_legacy | Panhard Bar |
| front_axle | Front Axle | select | — | dirt_midget_v1_legacy | Front Axle |
| nerf_bar_height | Nerf Bar Height | text | — | dirt_midget_v1_legacy | Nerf Bar Height |
| bumper_height | Bumper Height | text | — | dirt_midget_v1_legacy | Bumper Height |
| lead_location | Lead Location | text | — | dirt_midget_v1_legacy | Lead Location |
| lead_weight | Lead Weight (lbs) | number | — | dirt_midget_v1_legacy | Lead Weight (lbs) |

## Non-Wing Sprint Cars — `non_wing_sprint_v1`

Sections: General Chassis; Suspension Linkage / Roll Centers; Four Corners; Engine / Fuel / Drivetrain. Populated historical-only values appear in Previous sheet values.

Counts: 22 original keys reused in primary sections; 18 additional original keys retained; 65 new optional fields.

### Preserved original fields and label/section placement

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| total_weight | Total weight with driver (lb) | number | lb | non-wing-general | Total Weight (lbs) |
| rear_weight_pct | Rear weight (%) | number | % | non-wing-general | Rear Weight % |
| left_side_pct | Left weight (%) | number | % | non-wing-general | Left Side % |
| cross_weight | Cross weight (%) | number | % | non-wing-general | Cross Weight (%) |
| front_ride_height | Front frame ride height (in) | number | in | non-wing-general | Front Ride Height |
| rear_ride_height | Rear frame ride height (in) | number | in | non-wing-general | Rear Ride Height |
| toe | Front total toe / toe-out (in / fraction) | text | in / fraction | non-wing-general | Toe |
| lf_shock | LF Shock brand / model / valving | text | — | non-wing-corners | LF Shock |
| lf_torsion_bar | LF Torsion bar diameter / size | text | — | non-wing-corners | LF Torsion Bar |
| lf_pressure | LF Tire pressure — cold (psi) | number | psi | non-wing-corners | LF Pressure (psi) |
| rf_shock | RF Shock brand / model / valving | text | — | non-wing-corners | RF Shock |
| rf_torsion_bar | RF Torsion bar diameter / size | text | — | non-wing-corners | RF Torsion Bar |
| rf_pressure | RF Tire pressure — cold (psi) | number | psi | non-wing-corners | RF Pressure (psi) |
| lr_shock | LR Shock brand / model / valving | text | — | non-wing-corners | LR Shock |
| lr_pressure | LR Tire pressure — cold (psi) | number | psi | non-wing-corners | LR Pressure (psi) |
| rr_shock | RR Shock brand / model / valving | text | — | non-wing-corners | RR Shock |
| rr_pressure | RR Tire pressure — cold (psi) | number | psi | non-wing-corners | RR Pressure (psi) |
| lf_camber | LF Camber (deg) | number | deg | non-wing-corners | LF Camber |
| lf_caster | LF Caster (deg) | number | deg | non-wing-corners | LF Caster |
| rf_camber | RF Camber (deg) | number | deg | non-wing-corners | RF Camber |
| rf_caster | RF Caster (deg) | number | deg | non-wing-corners | RF Caster |
| gear_ratio | Final gear ratio | text | — | non-wing-drive | Gear Ratio |

### New optional fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| session_track | Track | text | — | non-wing-general | — |
| track_condition | Track condition / surface | text | — | non-wing-general | — |
| event_name | Event | text | — | non-wing-general | — |
| session_date | Date | text | — | non-wing-general | — |
| session_name | Session | text | — | non-wing-general | — |
| rear_weight | Rear weight (lb) | number | lb | non-wing-general | — |
| left_weight | Left weight (lb) | number | lb | non-wing-general | — |
| front_stagger | Front stagger (in) | number | in | non-wing-general | — |
| rear_stagger | Rear stagger (in) | number | in | non-wing-general | — |
| front_axle_offset | Front axle offset (in / left or right of center) | text | in / left or right of center | non-wing-general | — |
| toe_direction | Toe direction | select | — | non-wing-general | — |
| front_panhard_height | Front Panhard / T-Bar height (in / position) | text | in / position | non-wing-linkage | — |
| jacobs_ladder_paddle | Rear Jacob’s ladder paddle height / hole (in / hole) | text | in / hole | non-wing-linkage | — |
| jacobs_ladder_strap | Rear Jacob’s ladder strap length / hole (in / hole) | text | in / hole | non-wing-linkage | — |
| steering_arm_hole | Drag link steering / Ackermann hole | text | — | non-wing-linkage | — |
| lf_torsion_stop | LF Torsion stop turns / height (turns / in) | text | turns / in | non-wing-corners | — |
| lf_corner_weight | LF Corner weight (lb) | number | lb | non-wing-corners | — |
| lf_hot_pressure | LF Tire pressure — hot (psi) | number | psi | non-wing-corners | — |
| lf_tire_circumference | LF Tire circumference / rollout (in) | number | in | non-wing-corners | — |
| lf_temperature_inner | LF Tire temperature — inside (°F) | number | °F | non-wing-corners | — |
| lf_temperature_middle | LF Tire temperature — middle (°F) | number | °F | non-wing-corners | — |
| lf_temperature_outer | LF Tire temperature — outside (°F) | number | °F | non-wing-corners | — |
| rf_torsion_stop | RF Torsion stop turns / height (turns / in) | text | turns / in | non-wing-corners | — |
| rf_corner_weight | RF Corner weight (lb) | number | lb | non-wing-corners | — |
| rf_hot_pressure | RF Tire pressure — hot (psi) | number | psi | non-wing-corners | — |
| rf_tire_circumference | RF Tire circumference / rollout (in) | number | in | non-wing-corners | — |
| rf_temperature_inner | RF Tire temperature — inside (°F) | number | °F | non-wing-corners | — |
| rf_temperature_middle | RF Tire temperature — middle (°F) | number | °F | non-wing-corners | — |
| rf_temperature_outer | RF Tire temperature — outside (°F) | number | °F | non-wing-corners | — |
| lr_torsion_bar | LR Torsion bar diameter / size | text | — | non-wing-corners | — |
| lr_torsion_stop | LR Torsion stop turns / height (turns / in) | text | turns / in | non-wing-corners | — |
| lr_corner_weight | LR Corner weight (lb) | number | lb | non-wing-corners | — |
| lr_hot_pressure | LR Tire pressure — hot (psi) | number | psi | non-wing-corners | — |
| lr_tire_circumference | LR Tire circumference / rollout (in) | number | in | non-wing-corners | — |
| lr_temperature_inner | LR Tire temperature — inside (°F) | number | °F | non-wing-corners | — |
| lr_temperature_middle | LR Tire temperature — middle (°F) | number | °F | non-wing-corners | — |
| lr_temperature_outer | LR Tire temperature — outside (°F) | number | °F | non-wing-corners | — |
| rr_torsion_bar | RR Torsion bar diameter / size | text | — | non-wing-corners | — |
| rr_torsion_stop | RR Torsion stop turns / height (turns / in) | text | turns / in | non-wing-corners | — |
| rr_corner_weight | RR Corner weight (lb) | number | lb | non-wing-corners | — |
| rr_hot_pressure | RR Tire pressure — hot (psi) | number | psi | non-wing-corners | — |
| rr_tire_circumference | RR Tire circumference / rollout (in) | number | in | non-wing-corners | — |
| rr_temperature_inner | RR Tire temperature — inside (°F) | number | °F | non-wing-corners | — |
| rr_temperature_middle | RR Tire temperature — middle (°F) | number | °F | non-wing-corners | — |
| rr_temperature_outer | RR Tire temperature — outside (°F) | number | °F | non-wing-corners | — |
| lf_compression | LF Compression / bump setting (clicks / valving) | text | clicks / valving | non-wing-corners | — |
| lf_rebound | LF Rebound setting (clicks / valving) | text | clicks / valving | non-wing-corners | — |
| lf_upper_radius_rod_angle | LF Upper radius rod angle (deg) | number | deg | non-wing-corners | — |
| lf_lower_radius_rod_angle | LF Lower radius rod angle (deg) | number | deg | non-wing-corners | — |
| rf_compression | RF Compression / bump setting (clicks / valving) | text | clicks / valving | non-wing-corners | — |
| rf_rebound | RF Rebound setting (clicks / valving) | text | clicks / valving | non-wing-corners | — |
| rf_upper_radius_rod_angle | RF Upper radius rod angle (deg) | number | deg | non-wing-corners | — |
| rf_lower_radius_rod_angle | RF Lower radius rod angle (deg) | number | deg | non-wing-corners | — |
| lr_birdcage_upper_hole | LR Birdcage upper bar index / mount hole | text | — | non-wing-corners | — |
| lr_birdcage_lower_hole | LR Birdcage lower bar index / mount hole | text | — | non-wing-corners | — |
| lr_axle_spacer | LR Axle spacer width (in) | number | in | non-wing-corners | — |
| rr_birdcage_upper_hole | RR Birdcage upper bar index / mount hole | text | — | non-wing-corners | — |
| rr_birdcage_lower_hole | RR Birdcage lower bar index / mount hole | text | — | non-wing-corners | — |
| rr_axle_spacer | RR Axle spacer width (in) | number | in | non-wing-corners | — |
| injection_system | Fuel injection system | text | — | non-wing-drive | — |
| main_bypass_jet | Main fuel bypass jet size | text | — | non-wing-drive | — |
| high_speed_bypass_jet | Secondary / high-speed bypass jet size | text | — | non-wing-drive | — |
| gearbox_ratio | In / Out direct-drive gearbox ratio | text | — | non-wing-drive | — |
| quick_change_gear_pair | Quick-change rear-end gear pair | text | — | non-wing-drive | — |
| brake_bias_valve | In-cockpit brake bias valve setting | text | — | non-wing-drive | — |

### Retained previous-sheet fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| stagger | Stagger | number | — | non_wing_sprint_v1_legacy | Stagger |
| lr_tire_size | LR Tire Size | text | — | non_wing_sprint_v1_legacy | LR Tire Size |
| lr_spring | LR Spring (lbs) | number | — | non_wing_sprint_v1_legacy | LR Spring (lbs) |
| lr_wheel_offset | LR Wheel Offset | text | — | non_wing_sprint_v1_legacy | LR Wheel Offset |
| rr_tire_size | RR Tire Size | text | — | non_wing_sprint_v1_legacy | RR Tire Size |
| rr_spring | RR Spring (lbs) | number | — | non_wing_sprint_v1_legacy | RR Spring (lbs) |
| rr_wheel_offset | RR Wheel Offset | text | — | non_wing_sprint_v1_legacy | RR Wheel Offset |
| lr_trailing_arm | LR Trailing Arm | number | — | non_wing_sprint_v1_legacy | LR Trailing Arm |
| rr_trailing_arm | RR Trailing Arm | number | — | non_wing_sprint_v1_legacy | RR Trailing Arm |
| third_link | Torque Arm / 3rd Link | number | — | non_wing_sprint_v1_legacy | Torque Arm / 3rd Link |
| panhard_bar | Panhard Bar | text | — | non_wing_sprint_v1_legacy | Panhard Bar |
| front_axle | Front Axle | select | — | non_wing_sprint_v1_legacy | Front Axle |
| top_gear | Top Gear | number | — | non_wing_sprint_v1_legacy | Top Gear |
| bottom_gear | Bottom Gear | number | — | non_wing_sprint_v1_legacy | Bottom Gear |
| nerf_bar_height | Nerf Bar Height | text | — | non_wing_sprint_v1_legacy | Nerf Bar Height |
| fuel_mixture | Fuel Mixture | text | — | non_wing_sprint_v1_legacy | Fuel Mixture |
| lead_location | Lead Location | text | — | non_wing_sprint_v1_legacy | Lead Location |
| lead_weight | Lead Weight (lbs) | number | — | non_wing_sprint_v1_legacy | Lead Weight (lbs) |

## Winged Sprint Cars — `winged_sprint_v1`

Sections: General / Aero Platform; Top Wing; Nose Wing; Four Corners; Drivetrain / Fuel Injection. Populated historical-only values appear in Previous sheet values.

Counts: 32 original keys reused in primary sections; 27 additional original keys retained; 51 new optional fields.

### Preserved original fields and label/section placement

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| session_track | Track | text | — | winged-general | Track |
| session_name | Session | text | — | winged-general | Session |
| total_weight | Total weight with driver (lb) | number | lb | winged-general | Total weight (lb) |
| rear_weight_pct | Rear weight (%) | number | % | winged-general | Rear weight (%) |
| left_side_pct | Left weight (%) | number | % | winged-general | Left side weight (%) |
| cross_weight | Cross weight (%) | number | % | winged-general | Cross weight (%) |
| front_stagger | Front stagger (in) | number | in | winged-general | Front stagger (in) |
| rear_stagger | Rear stagger (in) | number | in | winged-general | Rear stagger (in) |
| top_wing_position | Top wing position — forward / aft on slider (in / position) | text | in / position | winged-top-wing | Top wing position (in) |
| top_wing_angle | Top wing angle (deg) | number | deg | winged-top-wing | Top wing angle (deg) |
| nose_wing_angle | Nose wing angle (deg) | number | deg | winged-nose-wing | Nose wing angle (deg) |
| lf_shock_setting | LF Shock brand / valving | text | — | winged-corners | LF Shock setting |
| lf_torsion_bar | LF Torsion bar size / diameter | text | — | winged-corners | LF Torsion bar diameter / rate |
| lf_turns_off_block | LF Torsion stop setting (turns / height) | text | turns / height | winged-corners | LF Turns off block |
| lf_corner_weight | LF Corner weight (lb) | number | lb | winged-corners | LF Corner weight (lb) |
| lf_cold_pressure | LF Tire pressure — cold (psi) | number | psi | winged-corners | LF Cold tire pressure (psi) |
| rf_shock_setting | RF Shock brand / valving | text | — | winged-corners | RF Shock setting |
| rf_torsion_bar | RF Torsion bar size / diameter | text | — | winged-corners | RF Torsion bar diameter / rate |
| rf_turns_off_block | RF Torsion stop setting (turns / height) | text | turns / height | winged-corners | RF Turns off block |
| rf_corner_weight | RF Corner weight (lb) | number | lb | winged-corners | RF Corner weight (lb) |
| rf_cold_pressure | RF Tire pressure — cold (psi) | number | psi | winged-corners | RF Cold tire pressure (psi) |
| lr_shock_setting | LR Shock brand / valving | text | — | winged-corners | LR Shock setting |
| lr_torsion_bar | LR Torsion bar size / diameter | text | — | winged-corners | LR Torsion bar diameter / rate |
| lr_turns_off_block | LR Torsion stop setting (turns / height) | text | turns / height | winged-corners | LR Turns off block |
| lr_corner_weight | LR Corner weight (lb) | number | lb | winged-corners | LR Corner weight (lb) |
| lr_cold_pressure | LR Tire pressure — cold (psi) | number | psi | winged-corners | LR Cold tire pressure (psi) |
| rr_shock_setting | RR Shock brand / valving | text | — | winged-corners | RR Shock setting |
| rr_torsion_bar | RR Torsion bar size / diameter | text | — | winged-corners | RR Torsion bar diameter / rate |
| rr_turns_off_block | RR Torsion stop setting (turns / height) | text | turns / height | winged-corners | RR Turns off block |
| rr_corner_weight | RR Corner weight (lb) | number | lb | winged-corners | RR Corner weight (lb) |
| rr_cold_pressure | RR Tire pressure — cold (psi) | number | psi | winged-corners | RR Cold tire pressure (psi) |
| final_drive | Final gear ratio | number | — | winged-drive | Final drive ratio |

### New optional fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| track_condition | Track condition / surface | text | — | winged-general | — |
| event_name | Event | text | — | winged-general | — |
| session_date | Date | text | — | winged-general | — |
| rear_weight | Rear weight (lb) | number | lb | winged-general | — |
| left_weight | Left weight (lb) | number | lb | winged-general | — |
| front_ride_height | Front frame ride height (in) | number | in | winged-general | — |
| rear_ride_height | Rear frame ride height (in) | number | in | winged-general | — |
| top_wing_size | Top wing size | text | — | winged-top-wing | — |
| top_wing_sideboard | Top wing sideboard angle / Gurney lip (deg / configuration) | text | deg / configuration | winged-top-wing | — |
| nose_wing_size | Nose wing size | text | — | winged-nose-wing | — |
| nose_wing_mount_hole | Nose wing mounting hole | text | — | winged-nose-wing | — |
| lf_hot_pressure | LF Tire pressure — hot (psi) | number | psi | winged-corners | — |
| lf_tire_circumference | LF Tire circumference / rollout (in) | number | in | winged-corners | — |
| lf_temperature_inner | LF Tire temperature — inside (°F) | number | °F | winged-corners | — |
| lf_temperature_middle | LF Tire temperature — middle (°F) | number | °F | winged-corners | — |
| lf_temperature_outer | LF Tire temperature — outside (°F) | number | °F | winged-corners | — |
| rf_hot_pressure | RF Tire pressure — hot (psi) | number | psi | winged-corners | — |
| rf_tire_circumference | RF Tire circumference / rollout (in) | number | in | winged-corners | — |
| rf_temperature_inner | RF Tire temperature — inside (°F) | number | °F | winged-corners | — |
| rf_temperature_middle | RF Tire temperature — middle (°F) | number | °F | winged-corners | — |
| rf_temperature_outer | RF Tire temperature — outside (°F) | number | °F | winged-corners | — |
| lr_hot_pressure | LR Tire pressure — hot (psi) | number | psi | winged-corners | — |
| lr_tire_circumference | LR Tire circumference / rollout (in) | number | in | winged-corners | — |
| lr_temperature_inner | LR Tire temperature — inside (°F) | number | °F | winged-corners | — |
| lr_temperature_middle | LR Tire temperature — middle (°F) | number | °F | winged-corners | — |
| lr_temperature_outer | LR Tire temperature — outside (°F) | number | °F | winged-corners | — |
| rr_hot_pressure | RR Tire pressure — hot (psi) | number | psi | winged-corners | — |
| rr_tire_circumference | RR Tire circumference / rollout (in) | number | in | winged-corners | — |
| rr_temperature_inner | RR Tire temperature — inside (°F) | number | °F | winged-corners | — |
| rr_temperature_middle | RR Tire temperature — middle (°F) | number | °F | winged-corners | — |
| rr_temperature_outer | RR Tire temperature — outside (°F) | number | °F | winged-corners | — |
| lf_camber | LF Camber (deg) | number | deg | winged-corners | — |
| lf_caster | LF Caster (deg) | number | deg | winged-corners | — |
| lf_radius_rod_angle | LF Radius rod angle (deg) | number | deg | winged-corners | — |
| lf_radius_rod_chassis_hole | LF Radius rod chassis mounting hole | text | — | winged-corners | — |
| rf_camber | RF Camber (deg) | number | deg | winged-corners | — |
| rf_caster | RF Caster (deg) | number | deg | winged-corners | — |
| rf_radius_rod_angle | RF Radius rod angle (deg) | number | deg | winged-corners | — |
| rf_radius_rod_chassis_hole | RF Radius rod chassis mounting hole | text | — | winged-corners | — |
| lr_birdcage_upper_hole | LR Birdcage upper bar index / mount hole | text | — | winged-corners | — |
| lr_birdcage_lower_hole | LR Birdcage lower bar index / mount hole | text | — | winged-corners | — |
| lr_radius_rod_hole | LR Radius rod mounting hole | text | — | winged-corners | — |
| rr_birdcage_upper_hole | RR Birdcage upper bar index / mount hole | text | — | winged-corners | — |
| rr_birdcage_lower_hole | RR Birdcage lower bar index / mount hole | text | — | winged-corners | — |
| rr_radius_rod_hole | RR Radius rod mounting hole | text | — | winged-corners | — |
| main_bypass_nozzle | Main fuel bypass nozzle size | text | — | winged-drive | — |
| high_speed_bypass_pressure | High-speed bypass valve pressure (psi) | number | psi | winged-drive | — |
| high_speed_bypass_nozzle | High-speed bypass nozzle size | text | — | winged-drive | — |
| wing_slider_status | Cockpit wing slider hydraulic pressure / status (psi / status) | text | psi / status | winged-drive | — |
| quick_change_gear_set | Quick-change gear set number / tooth pair | text | — | winged-drive | — |
| rear_brake_master_bias | Rear brake master-cylinder bias setting | text | — | winged-drive | — |

### Retained previous-sheet fields

| Machine key | Current label | Type | Unit | Current section | Previous label |
|---|---|---|---|---|---|
| session_weather | Weather | text | — | winged_sprint_v1_legacy | Weather |
| ambient_temperature | Ambient temperature (°F) | number | °F | winged_sprint_v1_legacy | Ambient temperature (°F) |
| track_temperature | Track temperature (°F) | number | °F | winged_sprint_v1_legacy | Track temperature (°F) |
| fuel_load | Fuel load (gal) | number | gal | winged_sprint_v1_legacy | Fuel load (gal) |
| driver_weight | Driver weight (lb) | number | lb | winged_sprint_v1_legacy | Driver weight (lb) |
| front_weight_pct | Front weight (%) | number | % | winged_sprint_v1_legacy | Front weight (%) |
| wheelbase | Wheelbase (in) | number | in | winged_sprint_v1_legacy | Wheelbase (in) |
| front_axle | Front axle specification | text | — | winged_sprint_v1_legacy | Front axle specification |
| front_panhard | Front panhard setting | text | — | winged_sprint_v1_legacy | Front panhard setting |
| jacobs_ladder | Jacobs ladder setting | text | — | winged_sprint_v1_legacy | Jacobs ladder setting |
| rear_axle_location | Rear axle location | text | — | winged_sprint_v1_legacy | Rear axle location |
| lf_block_size | LF Block size (in) | number | in | winged_sprint_v1_legacy | LF Block size (in) |
| lf_tire_size | LF Tire size | text | — | winged_sprint_v1_legacy | LF Tire size |
| lf_wheel_offset | LF Wheel offset (in) | number | in | winged_sprint_v1_legacy | LF Wheel offset (in) |
| rf_block_size | RF Block size (in) | number | in | winged_sprint_v1_legacy | RF Block size (in) |
| rf_tire_size | RF Tire size | text | — | winged_sprint_v1_legacy | RF Tire size |
| rf_wheel_offset | RF Wheel offset (in) | number | in | winged_sprint_v1_legacy | RF Wheel offset (in) |
| lr_block_size | LR Block size (in) | number | in | winged_sprint_v1_legacy | LR Block size (in) |
| lr_tire_size | LR Tire size | text | — | winged_sprint_v1_legacy | LR Tire size |
| lr_wheel_offset | LR Wheel offset (in) | number | in | winged_sprint_v1_legacy | LR Wheel offset (in) |
| rr_block_size | RR Block size (in) | number | in | winged_sprint_v1_legacy | RR Block size (in) |
| rr_tire_size | RR Tire size | text | — | winged_sprint_v1_legacy | RR Tire size |
| rr_wheel_offset | RR Wheel offset (in) | number | in | winged_sprint_v1_legacy | RR Wheel offset (in) |
| gear_stack | Gear ratios / stack (where adjustable) | text | — | winged_sprint_v1_legacy | Gear ratios / stack (where adjustable) |
| brake_bias | Front brake bias (%) | number | % | winged_sprint_v1_legacy | Front brake bias (%) |
| brake_pressure | Brake pressure setting | text | — | winged_sprint_v1_legacy | Brake pressure setting |
| brake_ducting | Brake ducting | text | — | winged_sprint_v1_legacy | Brake ducting |
