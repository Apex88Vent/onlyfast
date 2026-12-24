import type { PhoneMountOrientation } from './circuit/types';

type Sensor = { requestPermission?: () => Promise<string> };
async function allowed(sensor?: Sensor) {
  if (!sensor) return false;
  try {
    return !sensor.requestPermission || await sensor.requestPermission() === 'granted';
  } catch {
    return false;
  }
}

// iOS needs both requests in the tap handler, before any storage or network await.
// Orientation is optional. Denial must not suppress accelerometer data or GPS.
export function requestSessionStart(orientation: PhoneMountOrientation = 'top_forward') {
  const motion = allowed(window.DeviceMotionEvent as Sensor);
  const rotation = allowed(window.DeviceOrientationEvent as Sensor);
  return { orientation, motion, rotation };
}

export type SessionStart = ReturnType<typeof requestSessionStart>;
