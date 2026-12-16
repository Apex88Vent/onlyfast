// Synthetic provider responses for UI review. Live model output will vary.
export const trophyTruckExample = {
  primary_issue: 'The rear packs and bucks through repeated sand whoops. Graded-road performance was rated Good and is the baseline to preserve.',
  likely_causes: ['Slow rebound recovery could leave less travel for the next whoop. Rear kick could also follow deep compression or abrupt bump-stop engagement. Confirm which happens first.'],
  recommended_adjustment: ['Mark the current left and right rear bypass settings. Identify the rebound circuit active between impacts before trying a small, manufacturer-approved change toward faster recovery.'],
  why_it_may_help: ['If travel measurements confirm packing, quicker recovery may restore usable compression travel before the following crest.'],
  potential_trade_offs: ['Too much recovery speed can increase rear kick or upset graded-road stability. Recheck both at matched fuel load and shock temperature.'],
  test_procedure: ['With qualified crew, compare a short controlled whoop pass and a graded-road pass at the same conditions. Change one circuit only and revert if kick or instability increases.'],
  additional_information: ['Confirm the exact rear bypass models and adjuster direction. Note whether each kick follows a compressed landing or occurs near extension.'],
  telemetry_evidence: [],
};

export const class10Example = {
  primary_issue: 'Front deflection and harshness in the rock wash cost low-speed traction and steering accuracy.',
  likely_causes: ['Tire compliance, initial-stroke compression and steering or suspension binding can produce similar reports. The current feedback does not distinguish them.'],
  recommended_adjustment: ['Inspect the front tires, steering and joint movement first. Compare left and right pressures against the tire specifications before choosing one approved adjustment.'],
  why_it_may_help: ['A front wheel that follows small edges more readily can maintain contact and transmit less steering kick.'],
  potential_trade_offs: ['Greater compliance may increase steering delay or heat elsewhere. Check hardpack braking and front bite as well as rock-wash grip.'],
  test_procedure: ['Use a repeatable low-speed line with qualified crew after inspection. Keep throttle and tire temperature comparable, and revert if steering response degrades.'],
  additional_information: ['Record cold and hot pressures, exact shock models and whether deflection happens on the first edge or builds over several impacts.'],
  telemetry_evidence: [],
};

export const class10WhatIfExample = {
  primary_issue: 'Reducing rear droop may change traction over holes and the CV joints’ operating position at extension.',
  likely_causes: ['A plunge concern may come from axle length, geometry or the joint itself. The report alone cannot establish binding or available clearance through travel.'],
  recommended_adjustment: ['Have qualified crew check both rear axles through the intended travel with the exact CV specifications before changing the limit straps.'],
  why_it_may_help: ['A shorter verified operating range could avoid a troublesome extension condition if measurement confirms it. It cannot correct inadequate plunge elsewhere in the travel.'],
  potential_trade_offs: ['Less droop can lift an inside wheel sooner and reduce low-speed traction or recovery over consecutive holes.'],
  test_procedure: ['Check ride height, bump and droop on both sides in the shop first. Only compare an approved setting in a controlled low-speed test after clearing the mechanical concern.'],
  additional_information: ['Confirm per-side plunge and angle at ride height, bump and droop, plus the installed CV model and its allowable range.'],
  telemetry_evidence: [],
};
