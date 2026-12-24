import assert from 'node:assert/strict';
import test from 'node:test';
import { requestSessionStart } from '../src/features/track-trace/sessionStart.ts';

test('Start Session requests motion and orientation before leaving the tap handler', async t => {
  const calls: string[] = [];
  const motion = Promise.withResolvers<string>();
  const sensor = {
    requestPermission() {
      assert.equal(this, sensor);
      calls.push('motion');
      return motion.promise;
    }
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    DeviceMotionEvent: sensor,
    DeviceOrientationEvent: { requestPermission() { calls.push('orientation'); throw new Error('unavailable'); } }
  }});
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));

  const start = requestSessionStart('left_forward');
  assert.deepEqual(calls, ['motion', 'orientation']);
  assert.equal(start.orientation, 'left_forward');
  motion.resolve('granted');
  assert.equal(await start.motion, true);
  assert.equal(await start.rotation, false);
});

test('denied and unsupported sensors resolve without rejecting session startup', async t => {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    DeviceMotionEvent: { requestPermission: async () => 'denied' }
  }});
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));
  const start = requestSessionStart();
  assert.equal(await start.motion, false);
  assert.equal(await start.rotation, false);
  assert.equal(start.orientation, 'top_forward');
});

test('browsers without permission prompts enable supported motion events', async t => {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    DeviceMotionEvent: class {}, DeviceOrientationEvent: class {}
  }});
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));
  const start = requestSessionStart();
  assert.equal(await start.motion, true);
  assert.equal(await start.rotation, true);
});
