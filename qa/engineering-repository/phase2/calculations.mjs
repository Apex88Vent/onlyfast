// SI throughout. Every argument is mandatory, including the ratio convention and force signs.
function number(value, name, min = -Infinity, max = Infinity) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new RangeError('Invalid ' + name);
  return value;
}
function positive(value, name) {
  if (number(value,name) <= 0) throw new RangeError('Expected positive ' + name);
  return value;
}
function cornerLoads({ lfN,rfN,lrN,rrN }) {
  return [lfN,rfN,lrN,rrN].map((value,index) => number(value,['lfN','rfN','lrN','rrN'][index],0));
}
const define = (work,page,anchor,evidence,formula,inputs,units,limitations,compute) =>
  ({work,page,anchor,evidence,formula,inputs,units,limitations,compute});

export const calculations = Object.freeze({
  'corner-percentages': define('B3-48',20,'static wheel loads','INFERRED',
    'front = 100(LF + RF)/total; rear = 100(LR + RR)/total',
    ['lfN','rfN','lrN','rrN'],'%',
    'Static four-scale readings in the same force unit and vehicle condition. No inferred missing corner loads.',
    args => {
      const [lf,rf,lr,rr] = cornerLoads(args);
      const total = positive(lf+rf+lr+rr,'total load');
      return {front:100*((lf+rf)/total),rear:100*((lr+rr)/total)};
    }),
  'cross-weight': define('B1-17',8,'cross weight','INFERRED',
    '100(RF + LR)/(LF + RF + LR + RR)', ['lfN','rfN','lrN','rrN'],'%',
    'Explicit RF+LR convention from the guide. Compare like conditions and note other conventions.',
    args => {
      const [lf,rf,lr,rr] = cornerLoads(args);
      return 100*((rf+lr)/positive(lf+rf+lr+rr,'total load'));
    }),
  'rear-bite': define('B1-05',12,'left rear bite','INFERRED',
    'LR - RR',['lrN','rrN'],'N',
    'Explicit signed static rear-scale split convention. The reference discusses left-rear bite, without defining this calculation. This value is not available tire grip.',
    ({lrN,rrN}) => number(lrN,'lrN',0)-number(rrN,'rrN',0)),
  'rollout-stagger': define('B3-52',4,'right side tire is larger','INFERRED',
    'right circumference - left circumference',['rightM','leftM'],'m',
    'Explicit circumference convention. The RC source discusses the underlying right-to-left diameter difference. Do not confuse measured rollout with nominal diameter.',
    ({rightM,leftM}) => positive(rightM,'rightM')-positive(leftM,'leftM')),
  'spring-travel-ratio': define('B1-19',65,'wheel travel','DIRECT',
    'spring travel / wheel travel',['springTravelM','wheelTravelM'],'1',
    'Positive displacement magnitudes over the same interval. This implementation always reports spring/wheel, the reciprocal of the wheel/spring convention in some references.',
    ({springTravelM,wheelTravelM}) => positive(springTravelM,'springTravelM')/positive(wheelTravelM,'wheelTravelM')),
  'effective-wheel-rate': define('B3-48',51,'wheel center rate','DIRECT',
    'spring rate * (spring travel / wheel travel)^2',['springRateNPerM','ratio','convention'],'N/m',
    'Local, small-motion linearized relationship. The reference writes wheel/spring in the denominator. Excludes tire compliance, preload geometry terms and progressive stops.',
    ({springRateNPerM,ratio,convention}) => {
      const motionRatio = positive(ratio,'ratio');
      if (!['spring/wheel','wheel/spring'].includes(convention)) throw new RangeError('Explicit ratio convention required');
      return positive(springRateNPerM,'springRateNPerM')*(convention === 'spring/wheel' ? motionRatio : 1/motionRatio)**2;
    }),
  'spring-frequency': define('B3-48',54,'natural frequency','INFERRED',
    'sqrt(wheel rate / sprung corner mass)/(2π)',['wheelRateNPerM','sprungMassKg'],'Hz',
    'One linear undamped degree of freedom with rigid tire approximation. Do not substitute total corner mass or use this as a setup target.',
    ({wheelRateNPerM,sprungMassKg}) => Math.sqrt(positive(wheelRateNPerM,'wheelRateNPerM')/positive(sprungMassKg,'sprungMassKg'))/(2*Math.PI)),
  'equal-spring-roll-stiffness': define('B1-09',2,'spring spacing or span','DIRECT',
    'spring rate * spacing^2 / 2',['springRateNPerM','spacingM'],'N·m/rad',
    'Two equal, vertical springs directly across a rigid axle. Small angle. Spacing is measured between springs rather than tire centers.',
    ({springRateNPerM,spacingM}) => positive(springRateNPerM,'springRateNPerM')*positive(spacingM,'spacingM')**2/2),
  'longitudinal-load-transfer': define('B3-48',20,'longitudinal load transfer','DIRECT',
    'mass * longitudinal acceleration * CG height / wheelbase',['massKg','accelerationMps2','cgHeightM','wheelbaseM'],'N',
    'Quasi-static level-road model with no aero loads. Positive acceleration transfers load rearward, negative forward.',
    ({massKg,accelerationMps2,cgHeightM,wheelbaseM}) =>
      positive(massKg,'massKg')*number(accelerationMps2,'accelerationMps2')*number(cgHeightM,'cgHeightM',0)/positive(wheelbaseM,'wheelbaseM')),
  'lateral-load-transfer': define('B3-48',21,'cornering and lateral load transfer','DIRECT',
    'mass * lateral acceleration * CG height / track width',['massKg','accelerationMps2','cgHeightM','trackM'],'N',
    'Single-track rigid-body approximation using a consistent whole-vehicle lateral track. Not an axle-by-axle elastic load model or a tire-grip predictor.',
    ({massKg,accelerationMps2,cgHeightM,trackM}) =>
      positive(massKg,'massKg')*number(accelerationMps2,'accelerationMps2')*number(cgHeightM,'cgHeightM',0)/positive(trackM,'trackM')),
  'cg-relocation': define('B3-45',77,'center of gravity will move','DIRECT',
    'component mass * signed move / total mass',['componentKg','moveM','vehicleKg'],'m',
    'Whole-vehicle mass is unchanged. Use a signed move along the axis of interest.',
    ({componentKg,moveM,vehicleKg}) =>
      number(componentKg,'componentKg',0,positive(vehicleKg,'vehicleKg'))*number(moveM,'moveM')/vehicleKg),
  'brake-force-split': define('B3-43',49,'front brakes','INFERRED',
    'front = total * front fraction; rear = total * (1 - front fraction)',['totalN','frontFraction'],'N',
    'Arithmetic for an already measured or supplied axle force fraction. Pedal balance-bar position and line pressure are not axle force fraction.',
    ({totalN,frontFraction}) => {
      const fraction = number(frontFraction,'frontFraction',0,1);
      const total = number(totalN,'totalN',0);
      return {front:total*fraction,rear:total*(1-fraction)};
    }),
  'aerodynamic-force': define('B2-34',125,'lift coefficient','DIRECT',
    '0.5 * density * airspeed^2 * reference area * signed coefficient',
    ['densityKgPerM3','airSpeedMps','areaM2','coefficient'],'N',
    'Use airspeed and the reference area that defines the supplied signed coefficient. No coefficient extrapolation across pitch, yaw or ride height.',
    ({densityKgPerM3,airSpeedMps,areaM2,coefficient}) =>
      0.5*positive(densityKgPerM3,'densityKgPerM3')*number(airSpeedMps,'airSpeedMps',0)**2*
      positive(areaM2,'areaM2')*number(coefficient,'coefficient')),
  'gearing-speed': define('B3-45',86,'rolling radius','DIRECT',
    'rpm * 2π * rolling radius / (60 * gear reduction * final drive reduction)',
    ['engineRpm','rollingRadiusM','gearReduction','finalDriveReduction'],'m/s',
    'Steady engaged driveline with zero slip. Use effective rolling radius at the operating condition. Reductions are input speed divided by output speed.',
    ({engineRpm,rollingRadiusM,gearReduction,finalDriveReduction}) =>
      number(engineRpm,'engineRpm',0)*2*Math.PI*positive(rollingRadiusM,'rollingRadiusM')/
      (60*positive(gearReduction,'gearReduction')*positive(finalDriveReduction,'finalDriveReduction'))),
});

export function calculate(id, values) {
  if (!Object.hasOwn(calculations,id)) throw new RangeError('Unknown calculation');
  const spec = calculations[id];
  if (!values || Object.keys(values).length !== spec.inputs.length || !spec.inputs.every(name => Object.hasOwn(values,name))) {
    throw new RangeError('Supply exactly the named inputs');
  }
  const result = spec.compute(values);
  if (!(typeof result === 'number' ? [result] : Object.values(result)).every(Number.isFinite)) throw new RangeError('Result out of range');
  return { result, units:spec.units, evidence:spec.evidence, reference:{work:spec.work,pdfPage:spec.page} };
}
