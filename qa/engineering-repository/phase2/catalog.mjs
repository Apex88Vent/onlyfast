// Reviewed against indexed passages. These are editorial drafts awaiting technical approval.
// Each group supplies a canonical work and PDF page. Each row supplies a stable claim key,
// subject, applicability profile, locator, original summary, mechanism, and scope limitation.
export const corpusDrafts = [
  ['B1-00',1,[
    ['legacy-corner-datum','height','legacy','block size','Record block, preload turns and bar diameter separately at each corner.','They are separate settings on the legacy torsion sheet.','Use the matching legacy wingless chassis and setup datum.'],
  ]],
  ['B1-02',6,[
    ['roll-center-migration-force','roll-center','race','migration','Compare force introduction at working travel as well as the static roll-center location.','A migrating geometric point does not by itself quantify vertical jacking reactions.','Use the measured linkage and operating loads.'],
    ['instant-center-reference-force','instant-center','race','control arms','Separate vertical upright motion from static force transmission through the control arms.','The paper describes a load line for which the upright has no vertical displacement in its construction.','This depends on the modeled force line and link geometry.'],
  ]],
  ['B1-03',2,[
    ['roll-damper-symmetry','roll-damping','rollDamper','start off symmetrical','Start a dedicated roll damper comparison with a symmetric response for opposite roll directions.','Body roll in opposite directions is the mode of interest.','This is a baseline for a dedicated roll circuit, with exceptions for particular vehicles.'],
    ['roll-damper-rolloff','roll-damping','rollDamper','lower damping ratio','Check whether excessive damping persists in the higher-frequency roll motion.','The note describes rolling off damping at higher roll velocities to reduce oscillatory tire load.','Verify the angular displacement convention and damper linkage.'],
  ]],
  ['B1-04',3,[
    ['brake-release-segmentation','telemetry','brakeData','3 different release sections','Inspect the actual release trace before interpreting a single smoothness score.','A fragmented release can score misleadingly when the calculation averages each detected segment.','Match braking zones and keep the segmentation rule consistent.'],
  ]],
  ['B1-05',5,[
    ['harris-ride-height-datums','height','harris','front measurements','Measure front and rear ride heights from their respective Harris datums.','The front reference is to the control-arm pivot and the rear is an axle-to-frame measurement.','Do not compare these dimensions to ground-to-frame values.'],
    ['harris-toe-runout','toe','harris','broken bead','Inspect rim or bead runout when a straight scribe wanders as the tire spins.','Lateral tread motion can make repeated tape measurements disagree.','Verify at matched measurement heights after settling tire scrub.'],
  ]],
  ['B1-05',9,[
    ['harris-jbar-entry','panhard','harrisJ','tight entry','Inspect excessive frame-to-pinion J-bar angle when the Harris pushes in and through the middle.','The guide ties angle to body roll and side grip.','Frame and axle pickup moves differ. Verify the baseline dimension and geometry.'],
    ['harris-pull-bar-launch','third-link','harrisPull','initial launch','Distinguish launch traction from drive sustained down the straight before changing pull-bar angle.','The Harris guide describes more initial launch with more installed angle and less persistence farther down the straight.','Requires the specified pull-bar arrangement. No mount or angle value transfers.'],
    ['harris-exit-spring-options','springs','harrisCoil','soften RR spring','Compare rear spring alternatives for loose exit rather than changing both corners at once.','The Harris manual lists a softer right rear or a stiffer left rear as separate ways to tighten exit.','Check the installed coils and recheck entry and middle.'],
  ]],
  ['B1-05',12,[
    ['harris-bite-excess','weight-distribution','harris','excessive left rear bite','Check whether excessive left-rear static bias contributes to both entry and exit looseness.','The manual associates it with asymmetric braking traction and uneven rear tire loading off the corner.','Verify actual corner loads before blaming rear spring rate.'],
    ['harris-side-v-forward-bite','traction','harris','side bite is sometimes confused','Confirm whether the rear loses traction during power application or while carrying side load.','Side grip and drive traction are separate diagnostic targets in the guide.','Separate throttle pickup from the earlier corner report.'],
  ]],
  ['B1-06',7,[
    ['f308-pushrod-datum','height','f308','pushrod adjuster','Check the pushrod setting and reference ride height before comparing F308 alignment.','The manual assigns the pushrod adjuster to ride-height setting.','Use the correct configuration of the F308.'],
  ]],
  ['B1-06',16,[
    ['f308-castor-reference','caster','f308','apparent','Account for chassis attitude before comparing measured and true caster on an F308.','The upright reading is referenced to the attitude and the manual distinguishes it from true caster.','Avoid applying the example correction to another upright or chassis.'],
  ]],
  ['B1-06',33,[
    ['f308-gurney-configuration','aero','f308Wing','rear floor','Verify which rear wing and gurney configurations are authorized together.','The F308 manual treats the gurney and standard rear floor as configuration constraints.','Confirm the applicable series rules and exact manual edition.'],
  ]],
  ['B1-08',1,[
    ['road-bump-v-roll','compression','road','unsprung parts','Use the initial wheel response to a road input to isolate bump behavior.','Roll and wheel bump are different motions and can excite distinct damper regimes.','A disturbance at the tire is not a measurement of chassis roll damping.'],
  ]],
  ['B1-09',3,[
    ['unequal-spring-center','roll-stiffness','solid','toward the stiffer spring','For the reference’s simplified axle model, account for a spring-center shift when left and right rates differ.','The elastic balance point shifts toward the stiffer of the two vertical springs.','The elastic spring center does not replace a separate analysis of lateral linkage geometry.'],
  ]],
  ['B1-09',7,[
    ['driveline-diagonal-transfer','diagonal','shaftDrive','transverse weight transfer','Include driveline reaction when interpreting a change in dynamic diagonal loading.','In the shaft-drive example, accelerating and decelerating change diagonal loads differently.','Confirm shaft rotation and geometry before generalizing the sign.'],
  ]],
  ['B1-10',4,[
    ['four-platform-modes','geometry','race','heave','Separate heave, pitch, roll and diagonal warp when analyzing suspension traces.','The relative directions of the four wheel displacements identify different platform modes.','Use matched sensor signs and reference positions.'],
    ['rough-surface-compliance','springs','race','small movements','Assess compliance over repeat short road disturbances before assuming more support will improve grip.','The article describes the competing requirements of tire load variation and suspension support.','Favor evidence from the relevant tire and roughness. No universal softer-spring instruction.'],
  ]],
  ['B1-11',4,[
    ['swift-road-oval-baseline','geometry','swift','both road and oval','Select the matching road or oval Swift Atlantic 014.a setup guide before changing chassis geometry.','The article describes separate baselines for the two uses.','The article does not reproduce the underlying settings.'],
  ]],
  ['B1-13',5,[
    ['coastdown-rolling-resistance','aero-test','proto','low speed coast down tests','Characterize low-speed rolling resistance before fitting coastdown drag.','Deceleration reflects rolling losses as well as aerodynamic drag.','Use controlled opposite-direction runs and comparable mechanical condition.'],
  ]],
  ['B1-17',8,[
    ['x-wingless-heavy-platform','height','xWingless','for wet/heavy','Inspect the wingless ride-height option only after confirming wet or heavy track behavior.','The guide associates lowering the platform with a freer response chiefly on exit in those conditions.','Track-specific starting notes do not transfer to a slick or winged setup.'],
    ['x-wingless-cross-stiffness','diagonal','xWingless','for slick','Check the separate effects of ride height and diagonal load if the X4–X7 lacks grip on a slick surface.','The guide combines raised ride height and more cross weight.','The source does not establish the individual contribution of each change.'],
    ['x-wingless-rear-roll-center-phases','roll-center','xWingless','raising rear roll center','Distinguish the intended corner phase before evaluating X4–X7 rear roll-center height.','The manual describes different effects at entry and from middle to exit.','Confirm the wingless wishbone layout, mounting geometry and available travel.'],
  ]],
  ['B1-17',9,[
    ['x-winged-separate-roll-shock','roll-damping','xRollShock','RR roll shock','Identify the roll damper and the regular bump damper separately before evaluating cushion behavior.','With the guide’s dual-damper arrangement their compression settings control different motions.','Requires the winged X4–X7 and the actual RR roll-shock package.'],
    ['x-large-oval-wing-drag','wing','xWinged','less drag','Compare straightaway speed and corner support together when evaluating a lower top-wing angle on a larger oval.','The guide reduces angle on larger tracks for a drag benefit.','Verify wing travel, rule limits and turn balance instead of transferring a number.'],
  ]],
  ['B1-17',10,[
    ['x-shackle-arm-angle','axle-location','xCarrier','keep the arm angle constant','Recheck arm angle and axle position after changing X7 shackle pickup location.','The prescribed hole changes compensate for setup differences that would otherwise alter working linkage angle.','Match the X7 bearing carrier and note the effects of driver weight and ride height.'],
    ['x-short-wheelbase-weight','weight-distribution','xShort','too much rear weight bias','Scale the X7 axle-forward configuration rather than reusing the long-wheelbase weight baseline.','The guide identifies rear bias as a characteristic of its short-wheelbase arrangement.','Requires the X7 short wheelbase. The source gives exceptions for driver mass and placement.'],
  ]],
  ['B1-19',28,[
    ['sprung-unsprung-proportion','transfer','race','ratio of unsprung to sprung','Compare unsprung mass with the supported sprung mass when evaluating a wheel assembly change.','The same unsprung mass represents a different fraction of the suspension system on vehicles with different corner masses.','The source does not establish a universal acceptable ratio.'],
  ]],
  ['B1-19',29,[
    ['roll-axis-couple','roll-center','physics','roll axis','Compare the sprung-mass location with the roll axis to identify the roll moment arm.','The front and rear roll-center references form an axis and the lateral force height relative to that axis affects roll moment.','Use a consistent geometry definition at both axles.'],
  ]],
  ['B1-19',33,[
    ['anti-does-not-delete-transfer','anti-dive','physics','it reduces load transfer','Distinguish a change in pitch travel from a change in steady longitudinal load transfer.','Anti geometry changes the suspension force path without eliminating the inertial moment at the tire contact patches.','Check tire compliance and the actual braking or driving layout.'],
    ['ride-height-v-brake-dive','height','race','will not reduce the linear amount','Separate added ground clearance from reduced dive travel when diagnosing brake-zone rubbing.','Raising the starting platform may avoid contact without changing the incremental compression under braking.','Recheck droop, rake and geometry after static ride-height changes.'],
  ]],
  ['B1-19',35,[
    ['anti-squat-compliance','anti-squat','race','tire patter','Inspect compliance when the car patters under power after a change to anti-squat.','A more direct geometric reaction can inhibit bump response under drive in some layouts.','No fixed permissible anti-squat percentage follows from the example.'],
    ['roll-is-not-transfer','transfer','physics','cannot roll','Do not estimate total lateral transfer from visible body roll alone.','A vehicle without suspension roll can still transfer load through the overturning moment.','Use the relevant mass, lateral acceleration, height and effective track.'],
  ]],
  ['B1-19',65,[
    ['rising-rate-check','motion-ratio','race','increasing wheel rate','Measure installed motion ratio at multiple travel positions when the wheel rate changes through bump.','The relationship between spring travel and wheel travel can change as the spring line of action rotates.','The result is local to the linkage position and ratio convention.'],
    ['ride-and-roll-separation','roll-stiffness','race','wheel rate in roll','Distinguish a change in roll resistance from a change in equal-wheel ride stiffness.','Spring spacing and an anti-roll coupling can change roll response without an equivalent ride-rate change.','Include the fitted bar and actual motion ratios.'],
  ]],
  ['B1-19',68,[
    ['progressive-stop-contact','bump-gap','race','bottomed the suspension','Identify the point where a bump stop begins contributing to support.','A stop can add an additional load path near the end of travel.','Inspect its rate and clearance before attributing high wheel rate to the main spring.'],
  ]],
  ['B1-19',113,[
    ['brake-adjustment-sign','brake-bias','road','adjusted backwards','Verify and record which control direction increases front axle bias before comparing changes.','An unlabeled control can reverse the intended adjustment.','Confirm the actual mechanism and keep the starting balance recorded.'],
  ]],
  ['B1-19',135,[
    ['braking-instability-pattern','brake-bias','road','instability under the brakes','Distinguish front wandering from the rear rotating when the brakes are applied.','The symptom chart lists different potential causes for the two patterns.','Use wheel-lock or trace evidence and inspect alignment before changing bias.'],
  ]],
  ['B2-21',65,[
    ['kart-wet-rubber-line','track-evolution','kart','rubber and oil','Compare grip away from the dry racing line after rain.','The kart text describes reduced wet grip where accumulated rubber and oil cover the pavement.','Treat this as a surface observation and verify the grip transition at the current venue.'],
  ]],
  ['B2-22',3,[
    ['shaft-speed-input-sources','shaft-speed','race','shaft speed ranges','Relate shaft-velocity samples to the event before changing damper curves.','Body motions and sharp road inputs tend to occupy different regions of shaft velocity.','The article’s bins are illustrative. Shaft and vehicle speed are different quantities.'],
  ]],
  ['B2-22',5,[
    ['damper-thermal-drift','damper','race','monitor your dampers','Log operating temperature while comparing damper response or dyno curves.','A rear damper may receive considerable external heat from its installation.','Compare after equivalent warm-up and use the manufacturer’s test method.'],
  ]],
  ['B2-23',5,[
    ['prototype-clearance-reversal','aero','protoFloor','trend is reversed','Use measured floor load versus clearance through the expected travel range.','The prototype case shows rising downforce with reduced clearance until a lower region where the trend reverses.','The reversal height is specific to the tested geometry and conditions.'],
  ]],
  ['B2-24',53,[
    ['diffuser-underbody-flow','aero','protoFloor','smooth faired underbody','Evaluate the floor and diffuser as a coupled aerodynamic package.','The lecture describes load changes from the airflow under the smooth floor and shaped diffuser.','Check installation, ground simulation and attitude before extrapolating results.'],
  ]],
  ['B2-25',7,[
    ['driver61-damper-increase-hold','compression','road','Increase rear damping','Hold the generic rear damping increase direction on the throttle-understeer page.','The direction heading and the subsequent compression examples disagree.','Editorial conflict. Do not provide this direction as advice.'],
    ['driver61-damper-soften-hold','compression','road','soften bump','Hold the rear compression decrease direction on the throttle-understeer page.','The adjuster examples conflict with the heading and stated mechanism.','Editorial conflict. Do not provide this direction as advice.'],
  ]],
  ['B2-26',6,[
    ['material-condition-identity','rigidity','race','wrong alloys','Verify alloy and heat-treatment condition before treating equivalent-looking materials as interchangeable.','The same metal family can have different strength and fatigue properties in different conditions.','The excerpt does not establish material substitution or fabrication instructions.'],
  ]],
  ['B2-27',1,[
    ['f317-axle-specific-spring','torsion-bar','f317','torsion springs','Identify the front and rear spring mechanisms separately on the F317.','The F317 specification lists front torsion springs and conventional rear springs.','No F308 spacer procedure, spring rate or setup value follows from this sheet.'],
  ]],
  ['B2-28',11,[
    ['driver-phase-transition','driver-technique','roadDriver','cornering to acceleration','Record the transitions from braking into rotation and from rotation into throttle as separate observations.','The coaching material presents successive driving tasks through a corner.','Keep lap and corner conditions matched when comparing how those transitions change.'],
  ]],
  ['B2-29',3,[
    ['yaw-map-validation-window','telemetry','sim','realistic window of inputs','Use observed steering and sideslip to set the region of a yaw moment map to investigate.','The simulation map spans combinations a real driver may not use.','Simulation interpretation only. Do not convert an unconstrained map into a setup direction.'],
  ]],
  ['B2-30',3,[
    ['shaw-mixed-lane-classification','track-evolution','shaw','streaky','Record whether the actual lane crosses from slick to a traction patch.','The guide distinguishes a streaky track from a uniformly dry-slick or rubbered surface.','A single track label cannot describe all four tire paths.'],
  ]],
  ['B2-30',12,[
    ['shaw-rr-lower-raise','rear-steer','shaw','raise on chassis will loosen entry','Treat the Shaw right-rear lower pickup height as a potential whole-corner influence.','The guide links raising that pickup to freer entry, middle and exit.','Use the specific four-link baseline and protect phases already working.'],
    ['shaw-lr-upper-direction-trade','rear-steer','shaw','loosen entry slightly and tighten exit','Consider both phases when comparing left-rear upper chassis pickup changes.','The Shaw guide associates the raised position with a freer entry and tighter exit.','Do not confuse pickup height and pre-indexed link length.'],
  ]],
  ['B2-31',3,[
    ['body-sideslip-antenna-location','slip','dualGps','primary antenna position','Record antenna location before comparing a sideslip trace against one measured elsewhere on the vehicle.','Yaw motion changes the local velocity vector along the vehicle’s length.','Verify calibration and avoid claiming individual tire slip angle.'],
  ]],
  ['B2-33',5,[
    ['pitch-aero-sensitivity-axle','aero','protoFloor','rear axle downforce','Track front and rear load changes separately during a prototype pitch sweep.','The cited sweep shows a changing slope for rear load with pitch.','Pitch direction and magnitude are specific to the study. Total load does not establish aero balance.'],
  ]],
  ['B2-34',43,[
    ['aero-incidence-speed','aero','physics','dynamic pressure','Use relative airspeed when calculating dynamic pressure.','Dynamic pressure rises with the square of speed in the cited low-speed relation.','Check density and direction of the relative air velocity.'],
  ]],
  ['B2-34',125,[
    ['wing-finite-planform','aero','race','finite wing','Use aerodynamic data for the actual finite wing rather than substituting infinite-span section data.','Span and planform alter the lift relationship compared with a two-dimensional section.','Match the vehicle, wing geometry and reference area.'],
  ]],
  ['B2-35',2,[
    ['sim-combined-force-assumptions','simulation','sim','friction-circle','Document whether the simulated tire force limit treats longitudinal and lateral grip as equal.','The article describes a circular combined-force approximation under equal directional friction coefficients.','The model assumption does not establish a real tire force curve.'],
  ]],
  ['B2-36',3,[
    ['penske-rebound-packing','rebound','penske','pack down','Check compression travel recovery between successive bumps before blaming compression stiffness.','Too much rebound can leave less available stroke on the next hit and feel harsh.','Confirm adjuster function, temperature and the measured travel trace.'],
    ['penske-damper-spring-matching','damper','penske','large spring change','Recheck the damper adjustment window after a major spring-rate change.','An otherwise balanced spring and shock combination may need a different damping range after the change.','The source’s starting rule depends on the installed Penske circuit.'],
  ]],
  ['B3-40',10,[
    ['sim-phase-spring-table','springs','simLate','tighten middle','Keep the simulator’s mid-corner spring table separate from its exit guidance.','The iRacing setup document organizes spring effects by corner phase.','Only the stated simulation/car version. Do not transfer the values or directions to a physical Late Model.'],
  ]],
  ['B3-41',1,[
    ['sim-staged-tire-review','temperature','simGuide','determined by tire temperatures','Preserve the simulator guide’s staged use of tire readings before its feel-based changes.','This is a workflow for interpreting the simulation’s tire outputs.','Simulated temperature and wear responses require version context.'],
  ]],
  ['B3-42',2,[
    ['linear-model-slip-validity','slip','physics','assuming small angles','Treat a linear bicycle-model tire response as a small-angle comparison.','The model assumes tire force proportional to slip angle and linearizes trigonometric terms.','Do not infer force at large slip or near saturation from this model.'],
  ]],
  ['B3-43',49,[
    ['brake-bias-dynamic-demand','brake-bias','road','front brakes','Compare axle lockup with the actual braking condition when evaluating brake balance.','Different front and rear tire load and braking demand call for a distribution of axle effort.','The reference example is illustrative, with no recommendation to reuse its percentages.'],
  ]],
  ['B3-43',58,[
    ['early-apex-unwind','driver-technique','roadDriver','unwind the wheel','Review apex timing when steering lock cannot be unwound smoothly at exit.','An early apex can require additional rotation late and delay useful throttle.','Confirm the line and surface before assigning the symptom to alignment.'],
  ]],
  ['B3-43',101,[
    ['brake-turn-overlap-corner','braking','roadDriver','total amount of direction change','Compare brake release and throttle onset for corners with different required direction changes.','The illustrated brake-turn overlap changes with the corner geometry.','Compare like corners with speed and grip accounted for.'],
  ]],
  ['B3-43',279,[
    ['exit-bind-steering','sequence','roadDriver','holds excessive steering angle','Check for steering bind when the driver adds throttle while carrying substantial steering.','The text identifies continued steering as an added resistance during acceleration.','This can suggest an earlier cause. The timing alone does not prove it.'],
  ]],
  ['B3-44',67,[
    ['kart-brake-rotation-overlap','braking','kart','trail-braking','Compare braking overlap with initial rotation before attributing a kart entry issue to hardware.','The reference describes carrying reduced braking into the entry as a distinct technique.','Use the actual kart brake layout and grip.'],
  ]],
  ['B3-44',135,[
    ['kart-compound-history','tire-compound','kart','heat cycle','Record compound and heat history before comparing grip between kart tire sets.','Compound hardness and repeated heating can change their useful grip response.','Use manufacturer characteristics and matched tire temperature.'],
  ]],
  ['B3-45',12,[
    ['tire-load-sensitivity-pair','transfer','physics','cornering force with no weight transfer','Evaluate total grip of the tire pair after redistribution of vertical load.','The example uses diminishing force gain on the loaded tire compared with the force lost on the unloaded tire.','Do not assume a fixed tire coefficient across loads.'],
  ]],
  ['B3-45',14,[
    ['tire-sidewall-travel','tire-construction','race','section height','Distinguish sidewall deflection capacity from nominal tread width when comparing tire sizes.','A shorter section gives less available deflection in the reference’s comparison.','Construction and pressure need to match before attributing compliance to size.'],
  ]],
  ['B3-45',24,[
    ['live-axle-brake-reaction','anti-dive','solid','as the brakes','Confirm where a live axle routes brake reaction before classifying its lift or squat effect.','A torque reaction on the housing acts through the axle locating links.','Follow the actual brake mount, axle and link geometry.'],
  ]],
  ['B3-45',49,[
    ['balance-bar-force-v-pressure','brake-bias','balanceBar','parallel master cylinders','Distinguish the balance-bar mechanical force ratio from the resulting axle braking force.','The bar proportions pedal effort to the two cylinder pushrods.','Cylinder sizes, calipers, rotors and tires determine the final braking response.'],
  ]],
  ['B3-45',77,[
    ['track-width-cg-clearance','front-track','race','as vehicle track width grows','Evaluate track width and center-of-gravity height as competing lateral-load and packaging factors.','Greater track width reduces the modeled transfer for the same moment but yields diminishing change per increment.','Clearance, rules and geometry can outweigh that benefit.'],
  ]],
  ['B3-45',86,[
    ['gearing-thrust-crossing','gearing','race','thrust intersects','Compare wheel thrust at the same road speed on either side of a proposed shift.','Each gear maps engine torque and speed to a different wheel thrust curve.','Consider driveline losses, available traction, drag and actual rolling radius.'],
  ]],
  ['B3-45',92,[
    ['limited-slip-v-locked-behavior','differential','race','locked or locking','Verify whether the car uses a locked or friction limited-slip differential before interpreting corner behavior.','The mechanisms constrain left and right wheel speed differently and can trade exit traction against stability.','The source discusses alternatives and consequences rather than a universal replacement direction.'],
  ]],
  ['B3-45',99,[
    ['chassis-stiffness-to-mass','rigidity','race','torsional stiffness per pound','Consider torsional stiffness relative to mass when comparing structural layouts.','The reference distinguishes structural efficiency from absolute stiffness.','Design and fatigue suitability require evidence for the actual chassis.'],
  ]],
  ['B3-46',5,[
    ['force-center-jacking-terms','instant-center','race','vertical jacking force','Track the vertical jacking reaction when comparing a force-based roll-center construction to a geometric one.','The paper’s planar construction represents forces through links plus a jacking contribution.','Use the correct suspension model and tie-rod inclusion.'],
  ]],
  ['B3-48',34,[
    ['track-and-camber-through-travel','geometry','race','track width change','Measure track and camber through travel rather than relying solely on static alignment.','Linkage movement changes both wheel orientation and location.','Separate heave from opposed wheel travel.'],
  ]],
  ['B3-48',48,[
    ['helper-v-tender','springs','race','keep main spring','Distinguish a helper spring that retains the main spring at droop from a tender spring that stays active over part of travel.','The two stacked elements can change effective rate differently depending on whether a spring reaches solid height.','Confirm engagement and load range. The lecture wording about spring arrangement is unclear.'],
  ]],
  ['B3-49',15,[
    ['truck-arm-spring-base','roll-stiffness','truckArm','spring base','Compare spring mounting span when a truck-arm car needs more spring rate to reach a comparable roll response.','Inboard spring spacing reduces roll leverage.','Use the actual arm and spring motion ratio. A published rate example is not a target.'],
    ['panhard-length-lateral-migration','panhard','solidPanhard','a long panhard bar','Check lateral axle movement through bump on comparable Panhard bar installations.','A shorter bar sweeps a tighter arc for the same vertical displacement, other geometry equal.','Bar angle and mounting side matter. Do not transfer pickup dimensions.'],
  ]],
  ['B3-49',17,[
    ['bump-steer-working-attitude','bump-steer','race','mid-turn attitude','Measure toe change at a representative mid-turn attitude as well as static height.','Roll, steering and dive can move the linkage to a different region of its toe curve.','Measure the actual wheel travel range and report the sign convention.'],
    ['ackermann-steered-toe','ackermann','race','steering system','Compare dynamic toe separation as the wheels steer.','The steering linkage can add or reduce toe-out as steering angle increases.','A static toe correction does not substitute for measuring steer-dependent geometry.'],
  ]],
  ['B3-50',1,[
    ['hyper-jacobs-axle-location','jacobs-ladder','hyperWing','same side to side position','Recheck lateral rear axle location after changing the Jacobs ladder hole.','Moving this pickup can change the axle’s resting position unless linkage length is compensated.','Requires the winged Hyper arrangement. Do not infer the dimension or legal range.'],
    ['hyper-winged-rear-bottoming-package','bump-gap','hyperWing','only add one if the car bottoms','Check repeated LR entry contact before considering the guide’s matching ARS stop package.','The spring and stop package changes late-travel support.','The winged Lightning instruction is an exception to the winged X4–X7 note. Confirm package and interference.'],
  ]],
  ['B3-52',4,[
    ['rc-foam-no-inflation','tire-construction','rcFoam','do not have air','Treat foam RC tires as a compound-and-construction choice without an inflation adjustment.','This tire construction has no pneumatic pressure setting.','Confirm foam tires. Exclude pneumatic and real-car application.'],
    ['rc-foam-moisture-compound','tire-compound','rcFoam','tracks with moisture','Compare foam compound behavior against moisture and abrasiveness.','The guide associates its synthetic foam examples with moist surfaces and natural rubber blends with dryer abrasive ones.','Verify tire family and temperature. Compound names do not transfer.'],
    ['rc-tall-sidewall-grip-roll','tire-construction','rcFoam','traction rolls','Investigate sidewall deflection when a taller RC foam tire adds grip but starts producing traction rolls.','The guide describes a balance between increased side grip and excess deflection.','Check wheel diameter, compound and actual class rules first.'],
  ]],
  ['B3-52',9,[
    ['rc-toe-setup-sequence','toe','rc','after your camber','Set the toe baseline after ride height and camber and recheck it after changing linkage.','Geometry changes alter the effective steering link position.','Measure at the same ride height with the RC chassis settled.'],
  ]],
  ['B3-52',12,[
    ['rc-droop-extension','droop','rc','more droop is achieved','Record suspension extension available from static height before comparing droop settings.','The guide treats extra extension as a separate way to tune the RC chassis.','Confirm the measurement datum and independently installed limiters.'],
  ]],
  ['B3-52',17,[
    ['rc-caster-kickup-convention','caster','rc','total caster','Check whether the caster block reading includes chassis kickup.','In the illustrated RC layout, block angle adds algebraically to kickup.','Verify datum and sign before applying the example.'],
  ]],
];
