// The verification build is local and uses a simulated release gate.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.ONLYFAST_PLAYWRIGHT_MODULE
  ? pathToFileURL(path.resolve(process.env.ONLYFAST_PLAYWRIGHT_MODULE)).href
  : 'playwright');
const local = 'http://127.0.0.1:8197';
const disabled = 'http://127.0.0.1:8198';
const held = 'http://127.0.0.1:8199';
const output = process.env.ONLYFAST_MARKETING_SCREENSHOTS || 'tmp/marketing-seasonal';
const browser = await chromium.launch({ channel: 'chrome' });
await mkdir(output, { recursive: true });

async function open(origin, viewport, options = {}) {
  const context = await browser.newContext({ viewport, ...options });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.hostname === 'www.youtube-nocookie.com') return route.fulfill({ body: 'Test video', contentType: 'text/html' });
    if (route.request().resourceType() === 'font' || route.request().resourceType() === 'stylesheet') return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  return { page, context };
}

async function verifyLayout(page, width) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Page overflow at ${width}px`);
  const table = page.getByRole('table', { name: 'Upcoming 2027 membership comparison' });
  assert.ok(await table.isVisible(), `Shared pricing matrix at ${width}px`);
  const layout = await table.evaluate(el => {
    const box = item => item.getBoundingClientRect();
    const headings = [...el.querySelectorAll('.of-matrix-plan')];
    const cells = [...el.querySelectorAll('thead th')].slice(1);
    const lastRow = [...el.querySelectorAll('tbody tr:last-child td svg')];
    const traceRow = [...el.querySelectorAll('tbody tr:nth-last-child(2) td svg')];
    const checkY = marks => marks.map(mark => box(mark).top);
    return {
      overflow: el.scrollWidth > el.clientWidth,
      prices: headings.map(heading => box(heading.querySelector('.of-rate')).top),
      names: headings.map(heading => heading.querySelector('strong').textContent),
      visibleNames: headings.every(heading => {
        const name = heading.querySelector('strong');
        return name.scrollWidth <= name.clientWidth && box(name).width <= box(heading).width;
      }),
      xs: cells.map(cell => box(cell).left),
      right: box(cells.at(-1)).right,
      annualRight: box(headings[1].querySelector('.of-plan-annual')).right,
      recommended: headings[1].querySelector('.of-plan-recommendation').textContent,
      proBorder: getComputedStyle(cells[1]).borderLeftWidth,
      highlightedRows: [...el.querySelectorAll('tbody tr')].every(row =>
        getComputedStyle(row.cells[2]).backgroundColor !== getComputedStyle(row.cells[1]).backgroundColor),
      lastRow: checkY(lastRow),
      traceRow: checkY(traceRow),
    };
  });
  assert.equal(layout.overflow, false, `Pricing overflow at ${width}px`);
  assert.deepEqual(layout.names, ['Factory', 'Pro', 'Sportsman']);
  assert.ok(layout.visibleNames && layout.xs[0] < layout.xs[1] && layout.xs[1] < layout.xs[2] && layout.right <= width);
  assert.equal(layout.recommended, 'Recommended');
  assert.ok(layout.annualRight <= layout.xs[2] && layout.highlightedRows && layout.proBorder === '2px');
  for (const [values, count] of [[layout.prices, 3], [layout.lastRow, 3], [layout.traceRow, 2]]) {
    assert.equal(values.length, count);
    assert.ok(Math.max(...values) - Math.min(...values) < 1, `Unaligned pricing items at ${width}px`);
  }
}

try {
  const desktop = { width: 1440, height: 1000 };
  const { page, context } = await open(local, desktop);
  await page.clock.install({ time: new Date('2027-01-01T07:58:00Z') });
  await page.clock.pauseAt(new Date('2027-01-01T07:59:58Z'));
  await page.goto(local);
  await page.getByRole('heading', { name: 'Unwrap More Speed.' }).waitFor();
  assert.ok(await page.getByText('$5/month. Forever.', { exact: true }).isVisible());
  assert.equal(await page.locator('#lock-in-your-price').getAttribute('href'), '#promo-mobile-stores');
  assert.equal(await page.getByText('Why wait? Lock in Pro for $5 forever.').getAttribute('href'), '#lock-in-your-price');
  assert.equal(await page.locator('.of-snowfall').getAttribute('aria-hidden'), 'true');
  assert.equal(await page.locator('.of-snowfall').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  const layers = await page.locator('.of-snowfall').evaluate(el => [
    getComputedStyle(el, '::before').animationName,
    getComputedStyle(el, '::after').animationName,
    getComputedStyle(el.firstElementChild).animationName,
  ]);
  assert.equal(new Set(layers).size, 3);
  assert(!layers.includes('none'));
  for (const [selector, pseudo, image] of [
    ['.of-header', '::after', 'garland'],
    ['#pricing', '::before', 'garland'],
    ['.of-footer', '::before', 'wreath'],
    ['.of-hero-visual', '::before', 'wreath'],
    ['.of-logo', '::before', 'hat'],
  ]) {
    const computed = await page.locator(selector).first().evaluate((el, part) => ({
      image: getComputedStyle(el, part).backgroundImage,
      pointer: getComputedStyle(el, part).pointerEvents,
    }), pseudo);
    assert.ok(computed.image.includes(image));
    assert.equal(computed.pointer, 'none');
  }
  await page.getByRole('link', { name: 'Explore Features' }).click();
  assert.equal(new URL(page.url()).hash, '#features');
  const frame = page.locator('.of-video iframe');
  assert.equal(await frame.count(), 0, 'Video does not load or play before the visitor clicks');
  const play = page.getByRole('button', { name: 'Play OnlyFast Christmas promotional video' });
  assert.equal(await play.locator('img').getAttribute('src'), '/marketing/christmas-video-thumbnail.jpg');
  await play.click();
  const embedURL = new URL(await frame.getAttribute('src'));
  assert.equal(embedURL.href, 'https://www.youtube-nocookie.com/embed/0cSKM5S743g?autoplay=1&playsinline=1');
  assert.equal(await frame.getAttribute('loading'), 'lazy');
  assert.notEqual(await frame.getAttribute('allowfullscreen'), null);
  assert.equal(await frame.evaluate(el => Math.abs(el.clientWidth / el.clientHeight - 16 / 9) < .02), true);
  await frame.scrollIntoViewIfNeeded();
  await frame.contentFrame().getByText('Test video').waitFor();
  await page.locator('#pro-offer').screenshot({ path: path.join(output, 'christmas-promotion-private.png') });
  await page.clock.runFor(2200);
  await page.locator('#lock-in-your-price').waitFor({ state: 'detached' });
  assert.ok(await page.getByText('Your Pro rate stays with you.').isVisible());
  assert.equal(await page.getByText('Why wait? Lock in Pro for $5 forever.').count(), 0);
  assert.ok(await page.locator('.of-christmas').isVisible());
  assert.ok(await frame.isVisible());
  await context.close();
  console.log('PASS January 1 in-tab enrollment cutoff, festive layer, price banner, click-to-load video and fullscreen');

  for (const [userAgent, destination] of [
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'https://apps.apple.com/us/app/onlyfast/id6792149373'],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 8)', 'https://play.google.com/store/apps/details?id=app.onlyfast'],
  ]) {
    const mobile = await open(local, { width: 390, height: 844 }, { userAgent });
    await mobile.page.clock.setFixedTime(new Date('2026-12-20T20:00:00Z'));
    await mobile.page.goto(local);
    assert.equal(await mobile.page.locator('#lock-in-your-price').getAttribute('href'), destination);
    await mobile.context.close();
  }
  console.log('PASS iOS and Android enrollment links use the existing official stores');

  const rollover = await open(local, desktop);
  await rollover.page.clock.install({ time: new Date('2027-01-02T07:58:00Z') });
  await rollover.page.clock.pauseAt(new Date('2027-01-02T07:59:58Z'));
  await rollover.page.goto(local);
  await rollover.page.getByRole('heading', { name: 'Unwrap More Speed.' }).waitFor();
  await rollover.page.clock.runFor(2200);
  await rollover.page.locator('.of-video').waitFor({ state: 'detached' });
  assert.equal(await rollover.page.locator('.of-christmas').count(), 0);
  await rollover.context.close();
  console.log('PASS January 2 in-tab Christmas and video expiration');

  const off = await open(disabled, desktop);
  await off.page.clock.setFixedTime(new Date('2026-12-20T20:00:00Z'));
  await off.page.goto(disabled);
  await off.page.getByRole('heading', { level: 1 }).waitFor();
  assert.equal(await off.page.locator('.of-christmas, #lock-in-your-price').count(), 0);
  assert.ok(await off.page.getByRole('button', { name: 'Play OnlyFast Christmas promotional video' }).isVisible());
  await off.context.close();
  console.log('PASS official video remains available with the Christmas theme and promotion off');

  const protectedCopy = await open(held, desktop, { reducedMotion: 'reduce' });
  await protectedCopy.page.clock.setFixedTime(new Date('2026-12-20T20:00:00Z'));
  await protectedCopy.page.goto(held);
  await protectedCopy.page.getByRole('heading', { level: 1 }).waitFor();
  assert.ok(await protectedCopy.page.locator('.of-christmas').isVisible());
  assert.equal(await protectedCopy.page.locator('.of-snowfall').isVisible(), false);
  assert.equal(await protectedCopy.page.locator('.of-snowfall span').evaluate(el => getComputedStyle(el).animationName), 'none');
  assert.equal(await protectedCopy.page.locator('#lock-in-your-price').count(), 0);
  assert.ok(await protectedCopy.page.locator('.of-video').isVisible());
  const videoFollowsHero = await protectedCopy.page.locator('.of-hero').evaluate(hero =>
    hero.nextElementSibling?.classList.contains('of-video'));
  assert.equal(videoFollowsHero, true);
  const staticGauge = protectedCopy.page.locator('.of-track-gauge');
  await staticGauge.scrollIntoViewIfNeeded();
  const staticBefore = await staticGauge.getAttribute('data-simulated-g');
  await protectedCopy.page.waitForTimeout(350);
  assert.equal(await staticGauge.getAttribute('data-simulated-g'), staticBefore);
  assert.equal(await protectedCopy.page.getByRole('link', { name: /OnlyFast on YouTube/ }).count(), 0);
  for (const [name, href] of [
    ['Facebook', 'https://www.facebook.com/profile.php?id=61570795343961'],
    ['Instagram', 'https://www.instagram.com/onlyfast.app/'],
  ]) {
    const links = protectedCopy.page.getByRole('link', { name: new RegExp(`OnlyFast on ${name}`) });
    assert.equal(await links.count(), 2);
    for (const link of await links.all()) {
      assert.equal(await link.getAttribute('href'), href);
      assert.equal(await link.getAttribute('target'), '_blank');
    }
  }
  const pricing = protectedCopy.page.getByRole('table', { name: 'Upcoming 2027 membership comparison' });
  assert.match(await pricing.innerText(), /Factory\s+\$14\.99\s*\/month.*Recommended\s+Pro\s+\$7\.99\s*\/month.*\$60\/year.*37%.*Sportsman\s+\$4\.99\s*\/month/is);
  assert.match(await protectedCopy.page.locator('#of-pricing-terms').innerText(), /per race weekend/);
  assert.doesNotMatch(await protectedCopy.page.locator('html').innerHTML(), /only\s*laps/i);
  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await protectedCopy.page.setViewportSize({ width, height: 1000 });
    await verifyLayout(protectedCopy.page, width);
  }
  await protectedCopy.context.close();
  console.log('PASS reduced motion, offer hold, social links and aligned pricing at seven viewport widths');

  const motion = await open(local, desktop);
  await motion.page.goto(local);
  const gauge = motion.page.locator('.of-track-gauge');
  const ball = gauge.locator('[data-g-force-ball]');
  await gauge.scrollIntoViewIfNeeded();
  assert.ok(Number(await ball.getAttribute('cy')) > 80, 'Acceleration points down the gauge');
  await motion.page.waitForFunction(() => {
    const dot = document.querySelector('[data-g-force-ball]');
    return dot?.getAttribute('stroke') === '#FFD84A';
  });
  await motion.page.waitForFunction(() => {
    const dot = document.querySelector('[data-g-force-ball]');
    return dot?.getAttribute('stroke') === '#DC2626' && Number(dot.getAttribute('cy')) < 80;
  });
  await motion.page.evaluate(() => scrollTo(0, 0));
  await motion.page.waitForTimeout(350);
  const still = await gauge.getAttribute('data-simulated-g');
  await motion.page.waitForTimeout(350);
  assert.equal(await gauge.getAttribute('data-simulated-g'), still);
  await motion.context.close();
  console.log('PASS Track Trace acceleration, braking, app color thresholds, and offscreen pause');
} finally {
  await browser.close();
}
