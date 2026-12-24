import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { create, act } = require('react-test-renderer');

function loadRecorder(dependencies: Record<string, unknown>) {
  const source = readFileSync(new URL('../src/features/track-trace/TrackTraceRecorder.tsx', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports: {default?: React.ComponentType<Record<string, unknown>>} = {};
  new Function('require', 'exports', js)((name: string) => dependencies[name] ?? require(name), exports);
  return exports.default!;
}

test('ending during an upload acknowledges the last GPS fix before completing', async t => {
  const firstBatch = Promise.withResolvers<void>();
  const events: string[] = [];
  const samples: number[] = [];
  let tick: () => void;
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    setInterval(fn: () => void) { tick = fn; }, clearInterval() {}, addEventListener() {}, removeEventListener() {},
  } });
  let view: ReturnType<typeof create>;
  t.after(() => {
    if (view) act(() => view.unmount());
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  const gps = {
    running: false, requestWake() {}, releaseIfIdle() {},
    start() { gps.running = true; }, stop() { gps.running = false; },
  };
  const Recorder = loadRecorder({
    './api': { async traceRpc(name: string, args: Record<string, unknown>) {
      switch (name) {
        case 'get_track_trace_session': return { session: {} };
        case 'begin_track_trace_recording': return { track: null };
        case 'append_track_trace_samples':
          events.push('append ' + args.p_samples);
          if (events.length === 1) await firstBatch.promise;
          return;
        case 'complete_track_trace_recording':
          events.push('complete ' + args.p_sample_count);
          return { saved: true };
        default: throw Error(name);
      }
    } },
    './recordingJournal': { listDrafts: () => [], loadSamples: () => samples.slice(), putDraft() {}, putSample() {}, removeDraft() {} },
    './circuit/recorder': { CircuitRecorder: class { laps = []; samples = samples; finish() { return []; } } },
    './circuit/telemetryMath': {}, './useCircuitGps': { useCircuitGps: () => gps },
    './RunningSession': { RunningSession: 'running' }, './sessionStart': {},
    './views/PhoneOrientationCalibration': { PhoneOrientationCalibration: 'orientation' },
    '@/components/ui/button': { Button: 'button' }, '@/components/ui/card': { Card: 'section' },
    '@/components/ui/dialog': { Dialog:'div', DialogContent:'div', DialogHeader:'div', DialogTitle:'h2', DialogDescription:'p' },
  });
  await act(async () => {
    view = create(React.createElement(Recorder, {userId:'owner', sessionId:'session', initialStart:{}, onSaved:()=>events.push('saved')}));
  });
  samples.push(1);
  await act(async () => tick());
  assert.deepEqual(events, ['append 1']);
  samples.push(2);
  await act(async () => view.root.findByType('running').props.onEnd());
  const code = view.root.findByType('strong').children[0];
  await act(async () => view.root.findByType('input').props.onChange({ target: { value: code } }));
  await act(async () => view.root.findByType('form').props.onSubmit({ preventDefault() {} }));
  assert.equal(gps.running, false);
  assert.deepEqual(events, ['append 1']);
  await act(async () => firstBatch.resolve());
  assert.deepEqual(events, ['append 1', 'append 2', 'complete 2', 'saved']);
});
