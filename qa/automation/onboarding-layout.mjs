// Local-only browser QA. Run against a local Vite server or preview.
// All account responses are intercepted fixtures; nothing reaches a backend.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.ONLYFAST_PLAYWRIGHT_MODULE
  ? pathToFileURL(path.resolve(process.env.ONLYFAST_PLAYWRIGHT_MODULE)).href : 'playwright');
const origin = process.env.ONLYFAST_LAYOUT_URL || 'http://127.0.0.1:8080';
assert(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname), 'Local review only');
const out = path.resolve(process.env.ONLYFAST_ONBOARDING_OUTPUT || 'tmp/onboarding-2027');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-proxy-server'] });
const report = { layouts: [], checks: [], flows: [] };
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const next = page => page.locator('.of-intro-next').click();
async function localContext(options = {}) {
  const context = await browser.newContext(options);
  await context.addInitScript(() => localStorage.setItem('onlyfast_cookie_consent', 'declined'));
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  return context;
}
try {
  if (!process.argv.includes('--flows-only')) {
    const sizes = [[320,568],[360,640],[375,667],[390,844],[393,852],[412,915],[430,932],
      [768,1024],[820,1180],[1024,768],[1440,900],[1920,1080],[568,320],[844,390]];
    for (const [width, height] of sizes) {
      const context = await localContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin + '/app', { waitUntil: 'domcontentloaded' });
      await page.locator('.of-intro').waitFor();
      const slides = [];
      for (let slide = 1; slide <= 8; slide++) {
        await page.getByLabel(`Slide ${slide} of 8`, { exact: true }).waitFor();
        await page.mouse.move(0, 0);
        await settle(page);
        const metrics = await page.locator('.of-intro').evaluate(main => {
          const box = element => element.getBoundingClientRect().toJSON();
          const visual = [...main.querySelectorAll('.of-intro-demo svg')].find(el => getComputedStyle(el).display !== 'none');
          return { title: main.querySelector('h1').textContent, titleBox: box(main.querySelector('h1')),
            copy: box(main.querySelector('.of-intro-copy')), visual: box(visual),
            footer: box(main.querySelector('footer')), controls: [...main.querySelectorAll('nav button:not(:disabled)')].map(box),
            overflowX: document.documentElement.scrollWidth - innerWidth,
            overflowY: document.documentElement.scrollHeight - innerHeight,
            nestedOverflow: main.scrollHeight - main.clientHeight,
            palette: { page: getComputedStyle(main).backgroundColor, heading: getComputedStyle(main.querySelector('h1')).color,
              button: getComputedStyle(main.querySelector('.of-intro-next')).backgroundColor,
              panel: getComputedStyle(visual.querySelector('.of-v-panel')).fill,
              panelBorder: getComputedStyle(visual.querySelector('.of-v-panel')).stroke },
            activeAnimations: document.getAnimations().filter(a => a.playState === 'running').length };
        });
        slides.push(metrics);
        assert(metrics.overflowX <= 1 && metrics.overflowY <= 1, `${width}x${height} slide ${slide}: page overflow ${JSON.stringify(metrics)}`);
        assert(metrics.nestedOverflow <= 1, `${width}x${height} slide ${slide}: internal scrolling`);
        assert(metrics.visual.height >= 65, 'visual must remain visible');
        assert(metrics.visual.bottom <= metrics.footer.top + 1, 'visual overlaps navigation');
        if (width <= 760 && height > 480) assert(metrics.copy.bottom <= metrics.visual.top + 1, 'copy overlaps visual');
        for (const control of metrics.controls) assert(control.y >= 0 && control.bottom <= height + 1 && control.right <= width + 1, 'navigation outside viewport');
        assert.equal(metrics.activeAnimations, 0, 'reduced motion must disable animations');
        assert.deepEqual(metrics.palette, {page:'rgb(245, 245, 247)',heading:'rgb(26, 27, 35)',button:'rgb(0, 168, 232)',panel:'rgb(255, 255, 255)',panelBorder:'rgb(229, 231, 235)'}, 'slides must use the actual light app palette');
        assert.equal(await page.getByRole('button', { name: 'Skip Intro', exact: true }).count(), slide >= 5 ? 1 : 0);
        if ([320,390,430,768,1440].includes(width)) await page.screenshot({ path: path.join(out, `${width}-slide-${slide}.png`) });
        if (slide < 8) await next(page);
      }
      for (let slide = 7; slide >= 1; slide--) {
        await page.getByRole('button', { name: 'Previous slide', exact: true }).click();
        await page.getByLabel(`Slide ${slide} of 8`, { exact: true }).waitFor();
      }
      assert.deepEqual(errors, []);
      report.layouts.push({ width, height, slides });
      await context.close();
      console.log(`${width}x${height}: all 8 slides fit; reduced motion; Back passed`);
    }

    const context = await localContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(origin + '/app');
    await page.locator('.of-intro').waitFor();
    await page.addStyleTag({ content: '.of-intro { --of-top:47px !important; --of-bottom:34px !important; }' });
    for (let slide = 1; slide <= 8; slide++) {
      for (const height of [640,744,844]) {
        await page.setViewportSize({ width: 390, height }); await settle(page);
        assert(await page.locator('.of-intro-header').evaluate(el => el.getBoundingClientRect().top >= 47));
        assert(await page.locator('.of-intro-next').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight - 34 + 1));
        assert(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1));
      }
      if (slide < 8) await next(page);
    }
    report.checks.push('All slides respect simulated 47px top / 34px bottom safe areas and live height changes 640/744/844');
    await context.close();

    // Actual running animation, pause, unmount and restart checks.
    const motionContext = await localContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
    const motion = await motionContext.newPage();
    await motion.goto(origin + '/app');
    await motion.locator('.of-v-mobile .of-v-car').waitFor();
    const position = () => motion.locator('.of-v-mobile .of-v-car').evaluate(el => getComputedStyle(el).offsetDistance);
    const start = await position(); await motion.waitForTimeout(300); assert.notEqual(await position(), start, 'car must actually move');
    await motion.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await motion.locator('.of-intro[data-paused=true]').waitFor();
    const paused = await position(); await motion.waitForTimeout(150); assert.equal(await position(), paused, 'background animation must pause');
    await motion.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
    await motion.locator('.of-intro[data-paused=false]').waitFor();
    await motion.evaluate(() => { window.previousScene = document.querySelector('.of-intro-slide'); });
    await next(motion);
    assert(await motion.evaluate(() => !window.previousScene.isConnected), 'inactive scene must unmount');
    await motion.getByRole('button', { name: 'Previous slide' }).click();
    assert(await motion.locator('.of-v-mobile .of-v-car').evaluate(el => el.getAnimations()[0].currentTime < 500), 'revisit restarts animation');
    for (let slide = 1; slide <= 8; slide++) {
      await motion.waitForTimeout(80);
      assert(await motion.locator('.of-intro-slide').evaluate(el => el.getAnimations({ subtree: true }).some(a => a.playState === 'running')), `slide ${slide} needs real animation`);
      if (slide < 8) await next(motion);
    }
    report.checks.push('All scenes animate; car moves; document visibility pauses; inactive scenes unmount; revisits restart');
    await motionContext.close();


    const zoom = await localContext({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
    const zoomPage = await zoom.newPage();
    await zoomPage.goto(origin + '/app');
    await zoomPage.locator('.of-intro').waitFor();
    await zoomPage.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    for (let slide = 1; slide <= 8; slide++) {
      await zoomPage.getByLabel('Slide ' + slide + ' of 8', { exact: true }).waitFor();
      assert(await zoomPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      const control = zoomPage.locator('.of-intro-next');
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox();
      assert(box.y >= 0 && box.y + box.height <= 569, 'large text navigation is reachable');
      if (slide < 8) await next(zoomPage);
    }
    report.checks.push('All slides keep navigation reachable with 200% root text at 320px');
    await zoom.close();
  }

  // Exercise the actual application entry and selection handlers with intercepted
  // local fixtures. These responses never reach an account or a payment service.
  for (const exit of ['finish','skip']) {
    const context = await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
    const user={id:'00000000-0000-4000-8000-000000000088',aud:'authenticated',role:'authenticated',
      email:'onboarding-preview@example.invalid',app_metadata:{},user_metadata:{onboarding_completed:false}};
    const jwt=`${Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')}.${Buffer.from(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated'})).toString('base64url')}.local-fixture`;
    const session={access_token:jwt,token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'local-only',user};
    const state={active_class:null,tier:'rookie',can_change:true,unlimited:false,active_discipline:null,
      onboarding_step:'tutorial',onboarding_discipline:null,onboarding_race_class:null};
    const mutations=[];
    await context.route('**/*', async route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin) return route.continue();
      if(!url.hostname.endsWith('.supabase.co')) return route.abort();
      const request=route.request();
      let data=[];
      if(url.pathname.includes('/auth/v1/user')) data=user;
      else if(url.pathname.includes('/auth/v1/token')) data=session;
      else if(url.pathname.includes('/rpc/')) {
        const rpc=url.pathname.split('/').pop();
        if(rpc==='save_racing_onboarding_progress') {
          const args=request.postDataJSON();
          mutations.push({rpc,...args});
          Object.assign(state,{onboarding_step:args.p_step,onboarding_discipline:args.p_discipline,onboarding_race_class:args.p_class});
        } else if(rpc==='complete_racing_onboarding') {
          mutations.push({rpc});
          Object.assign(state,{active_class:state.onboarding_race_class,active_discipline:state.onboarding_discipline,onboarding_step:'complete'});
        }
        if (rpc === 'get_onlyfast_test_tier') data = null;
        else if (['get_active_race_class_state', 'save_racing_onboarding_progress', 'complete_racing_onboarding'].includes(rpc)) data = state;
      } else if(request.headers().accept?.includes('vnd.pgrst.object')) data=null;
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
    });
    await context.addInitScript(session=>{
      localStorage.setItem('onlyfast_cookie_consent','declined');
      localStorage.setItem('sb-thpyjvwtfvfxiufchrxn-auth-token',JSON.stringify(session));
    },session);
    const page=await context.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/app');
    await page.getByLabel('Slide 1 of 8',{exact:true}).waitFor();
    const last=exit==='finish'?8:5;
    for(let i=1;i<last;i++) await next(page);
    if(exit==='skip') await page.getByRole('button',{name:'Skip Intro',exact:true}).click();
    else await page.getByRole('button',{name:'LET’S GET FASTER',exact:true}).click();
    await page.getByRole('heading',{name:'Select Your Discipline',exact:true}).waitFor();
    assert.equal(state.onboarding_step,'discipline');
    assert.equal(state.active_class,null);
    await page.getByRole('button',{name:/^Dirt Track Oval -/}).click();
    await page.getByRole('heading',{name:'Select Your Car',exact:true}).waitFor();
    await page.getByRole('button',{name:'Go back to discipline selection',exact:true}).click();
    await page.getByRole('button',{name:/^Dirt Track Oval -/}).click();
    await page.getByRole('button',{name:/^Dwarf Cars -/}).click();
    await page.getByRole('heading',{name:'Choose Your OnlyFast Plan',exact:true}).waitFor();
    assert.equal(state.active_class,null);
    await page.getByRole('button',{name:'Go back',exact:true}).click();
    await page.getByRole('button',{name:/^Dwarf Cars -/}).click();
    await page.getByRole('button',{name:'Continue Free',exact:true}).click();
    await page.getByRole('button',{name:'Continue Saved Setup',exact:true}).waitFor();
    assert.equal(state.active_class,'Dwarf Cars');
    assert.equal(mutations.filter(m=>m.rpc==='complete_racing_onboarding').length,1);
    assert.deepEqual(errors,[]);
    await context.close();
    report.flows.push(`Actual /app browser ${exit} → discipline → car → plan → Rookie landing; Back works; no required selection bypassed`);
  }
} finally {
  const reportName = process.argv.includes('--flows-only') ? 'flow-results.json' : 'results.json';
  await writeFile(path.join(out, reportName), JSON.stringify(report, null, 2));
  for (const check of [...report.checks, ...report.flows]) console.log('PASS ' + check);
  await browser.close();
}
