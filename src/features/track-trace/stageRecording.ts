import { calculateDistanceMeters, type GpsPoint } from './circuit/onlylapsTrackScanUtils.ts';
import { samplePoint } from './circuit/recorder.ts';
import { createTelemetrySample, splitVehicleLongitudinalG } from './circuit/telemetryMath.ts';
import { smoothLapTelemetry } from './circuit/telemetrySmoothing.ts';
import type { LapTelemetrySample, MotionTelemetrySnapshot } from './circuit/types.ts';

export type StageSample = LapTelemetrySample & { interruptionBefore?: boolean };

// Open-route capture is adapted from OnlyLaps gumball_open (22f3725,
// useLapRecorder.ts). Distance and sampled speed follow the original live
// accumulator. A GPS interruption separates the two recorded route fragments.
export function captureStageSample(point: GpsPoint, motion: MotionTelemetrySnapshot, samples: StageSample[], interrupted: boolean): StageSample | null {
  const previous = samples.at(-1);
  const gapMs = previous ? Date.parse(point.timestamp) - Date.parse(previous.timestamp) : null;
  if (gapMs !== null && gapMs <= 0) return null;
  const sample: StageSample = createTelemetrySample({ gpsPoint: point, motion, sampleIndex: samples.length, lapNumber: null, trackId: null });
  if (previous && (interrupted || (gapMs !== null && gapMs > 10000))) sample.interruptionBefore = true;
  return sample;
}

export function stageSegmentDistance(previous: StageSample | undefined, current: StageSample): number {
  return previous && !current.interruptionBefore ? calculateDistanceMeters(samplePoint(previous), samplePoint(current)) : 0;
}

const measured = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
const maximum = (values: number[]) => values.length ? values.reduce((highest, value) => Math.max(highest, value)) : null;
const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

// Uses the original open-route smoothing, with no track projection or timing
// line. Missing measurements stay null, including GPS-only recordings.
export function summarizeStage(samples: StageSample[], elapsedMs: number) {
  const fragments: StageSample[][] = [];
  let distance = 0;
  samples.forEach((sample, index) => {
    if (index === 0 || sample.interruptionBefore) fragments.push([]);
    fragments.at(-1)!.push(sample);
    distance += stageSegmentDistance(samples[index - 1], sample);
  });
  const route = fragments.map(fragment => {
    const smoothing = smoothLapTelemetry({ samples: fragment, track: null, lapTimeMs: elapsedMs });
    return smoothing.smoothedTrace.length >= 2 ? smoothing.smoothedTrace : fragment.map(samplePoint);
  });
  const speeds = samples.map(sample => sample.speed).filter(measured);
  const longitudinal = samples.map(sample => sample.longitudinalG).filter(measured).map(splitVehicleLongitudinalG);
  return {
    route, distance: samples.length > 1 ? distance : null,
    maxSpeed: maximum(speeds), avgSpeed: average(speeds),
    maxLateral: maximum(samples.map(sample => sample.lateralG).filter(measured).map(Math.abs)),
    maxAcceleration: maximum(longitudinal.map(g => g.accelG).filter(measured)),
    maxBraking: maximum(longitudinal.map(g => g.brakingG).filter(measured)),
    avgAccuracy: average(samples.map(sample => sample.gpsAccuracy).filter(measured)),
  };
}
