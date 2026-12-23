import assert from 'node:assert/strict';
import test from 'node:test';
import { startScreenWakeLock } from '../src/features/track-trace/screenWakeLock.ts';

class Sentinel extends EventTarget {
  released = false;
  async release() {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

function fixture() {
  const locks: Sentinel[] = [];
  const commands: string[] = [];
  const messages: string[] = [];
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const host = Object.assign(new EventTarget(), {
    document,
    navigator: { wakeLock: { async request(type: string) {
      assert.equal(type, 'screen');
      const lock = new Sentinel();
      locks.push(lock);
      return lock;
    } } },
    median: { screen: {
      keepScreenOn() { commands.push('on'); },
      keepScreenNormal() { commands.push('normal'); }
    } },
    setTimeout, clearTimeout
  });
  function visibility(state: string) {
    document.visibilityState = state;
    document.dispatchEvent(new Event('visibilitychange'));
  }
  const start = () => startScreenWakeLock(message => messages.push(message), host as unknown as Window);
  return { host, locks, commands, messages, visibility, start };
}

test('foreground restoration, duplicate focus and repeated stop/start', async () => {
  const { host, locks, commands, visibility, start } = fixture();
  for (let i = 0; i < 5; i++) {
    const stop = start();
    host.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    assert.equal(locks.length, 2 * i + 1);
    visibility('hidden');
    assert.ok(locks.at(-1)?.released);
    visibility('visible');
    await Promise.resolve();
    assert.equal(locks.at(-1)?.released, false);
    stop();
    assert.ok(locks.every(lock => lock.released));
    assert.equal(commands.at(-1), 'normal');
    const count = commands.length;
    host.dispatchEvent(new Event('focus'));
    visibility('visible');
    assert.equal(commands.length, count);
  }
});

test('a request resolving after cancellation cannot replace a new session lock', async () => {
  const { locks, start, messages } = fixture();
  start()();
  const stop = start();
  await Promise.resolve();
  assert.deepEqual(locks.map(lock => lock.released), [true, false]);
  assert.equal(messages.length, 1);
  stop();
  assert.ok(locks[1].released);
});

test('visible revocation retries and stopping cancels pending recovery', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { start, locks } = fixture();
  const stop = start();
  await Promise.resolve();
  await locks[0].release();
  t.mock.timers.tick(5000);
  await Promise.resolve();
  assert.equal(locks.length, 2);
  await locks[1].release();
  stop();
  t.mock.timers.tick(10000);
  assert.equal(locks.length, 2);
});

test('Median works without a browser API and restores normal sleep on page exit', () => {
  const { host, commands, start } = fixture();
  Reflect.deleteProperty(host.navigator, 'wakeLock');
  const stop = start();
  host.dispatchEvent(new Event('pagehide'));
  host.dispatchEvent(new Event('pageshow'));
  stop();
  assert.deepEqual(commands, ['on', 'normal', 'on', 'normal']);
});

test('missing or rejected APIs are nonfatal', async () => {
  const { host, messages, start } = fixture();
  Reflect.deleteProperty(host, 'median');
  host.navigator.wakeLock.request = async () => { throw new Error('denied'); };
  const stop = start();
  await Promise.resolve();
  assert.match(messages[0], /unavailable/);
  stop();
  Reflect.deleteProperty(host.navigator, 'wakeLock');
  start()();
  assert.match(messages[1], /unavailable/);
});

test('native resume reasserts screen control and preserves the host callback', async () => {
  const { host, commands, start } = fixture();
  let calls = 0;
  const prior = () => { calls++; };
  const app = Object.assign(host, { median_app_resumed: prior });
  const stop = start();
  app.median_app_resumed();
  await Promise.resolve();
  stop();
  assert.equal(app.median_app_resumed, prior);
  assert.equal(calls, 1);
  assert.deepEqual(commands, ['on', 'on', 'normal']);
});

test('page exit during acquisition releases a late sentinel', async () => {
  const { host, locks, start } = fixture();
  const stop = start();
  host.dispatchEvent(new Event('pagehide'));
  await Promise.resolve();
  assert.ok(locks[0].released);
  host.dispatchEvent(new Event('pageshow'));
  await Promise.resolve();
  assert.equal(locks[1].released, false);
  stop();
});
