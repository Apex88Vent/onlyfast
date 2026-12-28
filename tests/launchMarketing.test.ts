import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { ambassadors, launchMarketing, publishedDrivers, tulsaOfferVisible } from '../src/pages/launchContent.ts';

// Exercise the actual page tree with each build flag, without initializing the app.
function components(release: boolean) {
  const { outputFiles } = buildSync({
    stdin: {
      contents: "export {default as Home} from './src/pages/PublicHome'; export {AmbassadorCarousel} from './src/pages/LaunchMarketing';",
      resolveDir: process.cwd(),
    },
    bundle: true, write: false, platform: 'node', packages: 'external',
    format: 'cjs', jsx: 'automatic', loader: { '.css': 'empty' },
    define: { 'import.meta.env': JSON.stringify({
      ONLYFAST_2027_RELEASE: release,
      VITE_ONLYFAST_2027_MARKETING: 'true', VITE_ONLYFAST_2027_PROMOTION: 'verified',
    }) },
  });
  const output = { exports: {} };
  new Function('module', 'require', outputFiles[0].text)(output, createRequire(import.meta.url));
  return output.exports;
}

const { Home, AmbassadorCarousel } = components(false);
const page = (component, review = false) => renderToStaticMarkup(
  React.createElement(StaticRouter, { location: '/' }, React.createElement(component, { review })),
);

test('Tulsa sponsorship and commercial replace seasonal content only at launch and in review', () => {
  assert.doesNotMatch(page(Home), /Tulsa Shootout|QcoWkmoIisI|OnlyFast ambassadors/i);
  const review = page(Home, true);
  const launch = page(components(true).Home);
  for (const html of [review, launch]) {
    assert.match(html, /Proud sponsor of the 2027 Tulsa Shootout/);
    assert.match(html, /B&amp;B Micros/);
    assert.match(html, /OnlyFast Caution/);
    assert.match(html, /youtube.com\/watch\?v=QcoWkmoIisI/);
    assert.doesNotMatch(html, /<iframe|christmas|0cSKM5S743g|pro-offer|lock-in-your-price|forever|OnlyLaps/i);
    assert.match(html, /Thomas Soper/);
    assert.match(html, /2027 membership comparison/);
    assert.match(html, /apps.apple.com/);
    assert.match(html, /play.google.com/);
    for (const [, src] of html.matchAll(/<img[^>]* src="(\/[^"]+)"/g)) {
      assert.ok(existsSync('public' + src), src);
    }
  }
  assert.match(review, /Tulsa27/);
  assert.match(review, /1 month free of OnlyFast Pro/);
  if (!launchMarketing.tulsa.offerVerified) assert.doesNotMatch(launch, /Tulsa27|1 month free/);
});

test('an unverified offer stays in review and can be disabled separately', () => {
  const event = { enabled: true, code: 'Tulsa27', offerVerified: false };
  assert.equal(tulsaOfferVisible(false, event), false);
  assert.equal(tulsaOfferVisible(true, event), true);
  assert.equal(tulsaOfferVisible(false, { ...event, offerVerified: true }), true);
  assert.equal(tulsaOfferVisible(true, { ...event, enabled: false }), false);
  assert.equal(tulsaOfferVisible(true, { ...event, code: ' ' }), false);
});

test('the four launch ambassadors use their own JPEG photos instead of placeholder badges', () => {
  const photos = new Set<string>();
  for (const name of ['Thomas Soper', 'Shane Sexton', 'Brandon Jesina', 'Chase Wilson']) {
    const driver = ambassadors.find(entry => entry.name === name);
    assert.ok(driver);
    const file = readFileSync('public' + driver.photo);
    assert.equal(file.subarray(0, 3).toString('hex'), 'ffd8ff', name);
    assert.ok(driver.alt.includes(name));
    photos.add(driver.photo);
  }
  assert.equal(photos.size, 4);
});

test('ambassadors omit incomplete entries and enable navigation only for multiple drivers', () => {
  const driver = ambassadors[0];
  const render = drivers => renderToStaticMarkup(React.createElement(AmbassadorCarousel, { drivers }));
  assert.deepEqual(publishedDrivers(ambassadors), ambassadors);
  assert.equal(render([]), '');
  assert.equal(render([{ ...driver, photo: '' }, { ...driver, quote: ' ' }]), '');
  const single = render([driver]);
  assert.match(single, /<blockquote>.*Sport Mods/);
  assert.doesNotMatch(single, /Next driver|Previous driver/);
  const multiple = render(ambassadors);
  assert.match(multiple, /Thomas Soper.*Shane Sexton.*Brandon Jesina/);
  assert.match(multiple, /410 non-wing sprint cars.*305 RaceSavers/);
  assert.match(multiple, /Track Trace can do.*Stock car racer · Navy veteran/);
  assert.match(multiple, /share setups and ideas with my crew with just a code.*Chase Wilson.*2026 class Rookie of the Year/);
  assert.match(multiple, /Previous driver/);
  assert.match(multiple, /Next driver/);
  assert.match(multiple, /aria-live="polite"/);
  assert.equal(multiple.match(/<figure/g)?.length, ambassadors.length);
});
