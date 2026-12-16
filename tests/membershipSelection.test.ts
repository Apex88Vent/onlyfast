import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function renderPlans(native: boolean, allowWebCheckout = false, enabled = false, onboarding = false) {
  const cache = new Map<string, any>();
  function load(file: string): any {
    if (cache.has(file)) return cache.get(file);
    const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
      .replaceAll('import.meta.env.ONLYFAST_2027_PREVIEW','false');
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', js)((name: string) => {
      if (name === '@/hooks/useRelease2027Controls') return { useRelease2027Controls: () => ({}) };
      if (name === '@/lib/analytics') return { trackEvent() {}, trackScreen() {}, enterAnalyticsScreen: () => () => {} };
      if (name === 'react') return { ...React, useEffect: () => {} };
      if (name === '@/lib/paymentVisibility') return { hideExternalPayments: native };
      if (name === '@/lib/nativePurchases') return { nativePurchasesEnabled: enabled };
      if (name === '@/lib/membership') return load('lib/membership.ts');
      if (name.includes('trustedMembership')) return { getTrustedMembership: () => null };
      if (name.includes('testAccount')) return { isCurrentUserTestAccount: () => false };
      if (name === '@/lib/supabase' || name === '@/lib/subscription') return {};
      if (name === './NativeSubscriptionControls' || name === './StripeBuyButton') return { default: ({ purchaseLabel, onVerified }: { purchaseLabel?: string; onVerified?: () => void }) => {
        assert.equal(name, './NativeSubscriptionControls', 'Native plans must use the stock paywall');
        return React.createElement('button', { disabled: !enabled, onClick: onVerified }, enabled ? purchaseLabel || 'View Pro and Teams subscriptions' : 'Subscription unavailable');
      }, __esModule: true };
      if (name === './TestSubscriptionGate') return { __esModule: true, default: ({ children }: { children: React.ReactNode }) => children };
      if (name === './Subscription2027Plans') return { __esModule: true, default: () => { throw new Error('2027 plans must not mount in legacy builds'); } };
      if (name.startsWith('./')) return load('components/' + name.slice(2) + '.tsx');
      return require(name);
    }, mod, mod.exports);
    cache.set(file, mod.exports);
    return mod.exports;
  }
  const Plan = load('components/PlanSelection.tsx').default;
  return { Component: Plan, html: renderToStaticMarkup(React.createElement(Plan, { userId: 'user', onComplete: () => {}, allowWebCheckout, onboarding })), limits: load('lib/membership.ts').tierLimits };
}
test('native-disabled membership shows all plans, free continuation, accurate limits, accessible locks', () => {
  const { html, limits } = renderPlans(true);
  assert.match(html, /Choose Your OnlyFast Plan/);
  for (const plan of ['Rookie', 'Pro', 'Teams']) assert.match(html, new RegExp('>' + plan + '<'));
  assert.doesNotMatch(html.match(/<button[^>]*>Continue Free<\/button>/)?.[0] || 'missing', /\sdisabled(?:=|>)/);
  assert.match(html, />Continue Free<\/button>/);
  assert.equal((html.match(/<button[^>]*disabled[^>]*>Subscription unavailable<\/button>/g) || []).length, 2);
  assert.doesNotMatch(html, /Coming Soon/);
  assert.match(html, /Free Forever/); assert.match(html, /localized price and choose Pro or Teams in the store paywall/);
  assert.match(html, /role="table" aria-label="OnlyFast membership features"/);
  assert.match(html, /Locked/); assert.match(html, /Included/);
  assert.equal(limits.rookie.setupAssistsPerRaceWeekend, 1);
  assert.match(html, /1 \/ weekend/);
  assert.equal(limits.rookie.maxRaceWeekendSetups, 2);
  assert.equal(limits.pro.maxCars, 1); assert.equal(limits.team.maxCars, 'unlimited');
  assert.match(html, /\$5/); assert.match(html, /\$8/);
  assert.match(html, /prices shown in USD/);
  assert.doesNotMatch(html, /Store pricing/);
  assert.match(html, /Compare All Features/);
  assert.match(html, /<details/);
  assert.match(html, /Best for Solo Racers/);
  assert.doesNotMatch(html, /Most Popular/);
  assert.deepEqual([...html.matchAll(/data-plan="([^"]+)"/g)].map(match => match[1]), ['team', 'pro', 'rookie']);
});

test('reviewed activation removes native Coming Soon and uses the stock paywall for both paid plans', () => {
  const { html } = renderPlans(true, false, true);
  assert.doesNotMatch(html, /Coming Soon/);
  assert.match(html, /Unlock Pro/);
  assert.match(html, /Go Unlimited/);
  assert.match(html, />Continue Free<\/button>/);
});
test('web membership retains separate Pro and Teams checkout choices', () => {
  const { html } = renderPlans(false, true);
  assert.match(html, /Unlock Pro/); assert.match(html, /Go Unlimited/);
  assert.doesNotMatch(html, /Coming Soon/);
  assert.match(html, /\$5/); assert.match(html, /\$8/);
});
test('web onboarding offers plan selection without advertising Coming Soon or loading Stripe', () => {
  const { html } = renderPlans(false, false, false, true);
  assert.doesNotMatch(html, /Coming Soon|stripe-buy-button/);
  assert.match(html, />Unlock Pro<|>Go Unlimited</);
  assert.match(html, />Continue Free<\/button>/);
});

test('native onboarding uses localized paywall prices, stock choices, monthly terms and working legal routes', () => {
  const { html } = renderPlans(true, false, true, true);
  assert.match(html, /prices shown in USD/);
  assert.match(html, /Unlock Pro/); assert.match(html, /Go Unlimited/);
  assert.match(html, /actual localized price and billing terms/);
  assert.match(html, /renew monthly/);
  for (const path of ['/privacy-policy', '/terms-of-service']) assert.match(html, new RegExp(`href="${path}"`));
  assert.doesNotMatch(html, /Coming Soon/);
});

test('simultaneous verified paid callbacks share one onboarding completion request', async () => {
  const { create, act } = require('react-test-renderer');
  const { Component } = renderPlans(true, false, true, true);
  let finish!: () => void;
  const saved = new Promise<void>(resolve => { finish = resolve; });
  let requests = 0;
  let view: any;
  await act(async () => { view = create(React.createElement(Component, { userId: 'user', onboarding: true, onComplete: async () => { requests++; await saved; } })); });
  try {
    const paid = view.root.findAllByType('button').filter((b: any) => ['Unlock Pro', 'Go Unlimited'].includes(b.children.join('')));
    assert.equal(paid.length, 2);
    await act(async () => {
      const first = paid[0].props.onClick();
      const second = paid[1].props.onClick();
      assert.equal(requests, 1);
      finish(); await Promise.all([first, second]);
    });
  } finally { await act(async () => view.unmount()); }
});

test('tapping either native plan card forwards once to its accessible plan action', async () => {
  const { create, act } = require('react-test-renderer');
  const { Component } = renderPlans(true, false, true);
  let view: any;
  await act(async () => { view = create(React.createElement(Component, { userId: 'user', onComplete: () => {} })); });
  try {
    const cards = view.root.findAllByType('article').filter((node: any) => typeof node.props.onClick === 'function');
    assert.equal(cards.length, 2);
    for (const card of cards) {
      let clicked = 0;
      const event = {
        target: { closest: () => null },
        currentTarget: { querySelector: (selector: string) => {
          assert.equal(selector, '[data-plan-action]');
          return { click: () => { clicked++; } };
        } },
      };
      card.props.onClick(event);
      assert.equal(clicked, 1);
      card.props.onClick({ ...event, target: { closest: () => ({}) } });
      assert.equal(clicked, 1, 'The real button/link handles its own click without a duplicate');
    }
  } finally { await act(async () => view.unmount()); }
});
