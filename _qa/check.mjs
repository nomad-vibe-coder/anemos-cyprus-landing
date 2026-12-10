// QA harness: headless Chrome (file://) + CDP
// Checks: console errors, layout overflow, quiz flow, calculators, modal, screenshots
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE_URL = pathToFileURL(path.join(ROOT, 'index.html')).href;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CDP_PORT = 9450;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const report = { checks: [], consoleErrors: [], pageErrors: [], screenshots: [] };
function check(name, value, expected) {
  const pass = expected === undefined ? !!value : value === expected;
  report.checks.push({ name, value, pass });
  return pass;
}

async function waitVersion(tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      if (r.ok) return true;
    } catch { /* retry */ }
    await sleep(250);
  }
  throw new Error('CDP not ready');
}

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--no-proxy-server', '--proxy-bypass-list=*', '--hide-scrollbars', '--mute-audio',
  '--allow-file-access-from-files',
  '--remote-debugging-port=' + CDP_PORT,
  '--remote-allow-origins=*',
  '--user-data-dir=' + path.join(ROOT, '_qa', 'chrome-profile'),
  '--window-size=1440,900',
  PAGE_URL
], { stdio: 'ignore' });

let ws;
try {
  await waitVersion();
  await sleep(2500);
  const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && t.url.startsWith('file:'));
  if (!page) throw new Error('page target not found: ' + JSON.stringify(list.map((t) => t.url)));

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    } else if (m.method) events.push(m);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++id;
    pending.set(i, { resolve, reject });
    ws.send(JSON.stringify({ id: i, method, params }));
    setTimeout(() => { if (pending.has(i)) { pending.delete(i); reject(new Error('timeout ' + method)); } }, 15000);
  });
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(function(){${expr}})()`, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await sleep(1200);

  // ---------- render ----------
  check('title ok', /ANEMOS/.test(await evaluate(`return document.title;`)), true);
  check('quiz options rendered', await evaluate(`return document.querySelectorAll('.q-opt').length;`), 4);
  check('budget calc filled', await evaluate(`return /£\\d/.test(document.querySelector('#budgetOneTime').textContent);`), true);
  check('yield calc filled', await evaluate(`return /\\d/.test(document.querySelector('#yieldNet').textContent);`), true);
  check('residence calc filled', await evaluate(`return document.querySelector('#rCategory').textContent.trim() !== '—';`), true);
  check('school calc filled', await evaluate(`return /\\d/.test(document.querySelector('#sYear').textContent);`), true);
  check('header sticky class toggles', await evaluate(`
    const h = document.querySelector('#header');
    window.scrollTo(0, 600);
    return true;`), true);
  await sleep(400);
  check('header scrolled state', await evaluate(`return document.querySelector('#header').classList.contains('is-scrolled');`), true);
  await evaluate(`window.scrollTo(0,0); return 1;`);
  await sleep(300);

  // ---------- images ----------
  // прокручиваем страницу шагами, чтобы догрузились lazy-изображения
  const pageHeight = await evaluate(`return document.documentElement.scrollHeight;`);
  for (let y = 0; y < pageHeight; y += 500) {
    await evaluate(`window.scrollTo(0, ${y}); return 1;`);
    await sleep(120);
  }
  await evaluate(`window.scrollTo(0, 0); return 1;`);
  await sleep(1500);

  const imgs = await evaluate(`
    document.querySelectorAll('img[loading="lazy"]').forEach(function (i) { i.loading = 'eager'; });
    return new Promise(function (resolve) {
      setTimeout(function () {
        const list = [...document.images].map(function (i, idx) {
          return { idx: idx, alt: i.alt.slice(0, 24) || '(no alt)', w: i.naturalWidth, ok: i.naturalWidth > 0 };
        });
        resolve({ total: list.length, broken: list.filter(function (i) { return !i.ok; }) });
      }, 1200);
    });
  `);
  check('images loaded', imgs.broken.length === 0, true);
  if (imgs.broken.length) report.checks.push({ name: 'broken images', value: imgs.broken, pass: false });
  report.checks.push({ name: 'images count', value: imgs.total, pass: imgs.total >= 6 });

  // ---------- layout ----------
  for (const vp of [
    { w: 1440, h: 900, n: 'desktop' },
    { w: 1024, h: 768, n: 'laptop' },
    { w: 768, h: 1024, n: 'tablet' },
    { w: 375, h: 812, n: 'mobile' }
  ]) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.w < 800 });
    await sleep(600);
    const res = await evaluate(`
      const vw = document.documentElement.clientWidth;
      const bad = [];
      document.querySelectorAll('main *, header *, footer *').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 2) {
          const cs = getComputedStyle(el);
          if (cs.position === 'absolute' || cs.position === 'fixed') return;
          if (el.closest('.hero__media, .lead-section__bg, .calc-section__bg')) return;
          bad.push(el.tagName + '.' + String(el.className).split(' ')[0] + ':' + Math.round(r.right - vw));
        }
      });
      return { scrollW: document.documentElement.scrollWidth, vw, bad: [...new Set(bad)].slice(0, 10) };
    `);
    check('no h-scroll @' + vp.n, res.scrollW <= res.vw + 1, true);
    if (res.bad.length) report.checks.push({ name: 'overflow @' + vp.n, value: res.bad, pass: false });

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(ROOT, '_qa', 'shot-' + vp.n + '.png');
    fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
    report.screenshots.push(file);
  }

  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(500);

  // ---------- quiz flow ----------
  for (let i = 0; i < 6; i++) {
    await evaluate(`const o = document.querySelector('.q-opt'); if (o) o.click(); return 1;`);
    await sleep(300);
    if (i < 5) { await evaluate(`document.querySelector('#quizNext').click(); return 1;`); await sleep(260); }
  }
  await evaluate(`document.querySelector('#quizNext').click(); return 1;`);
  await sleep(600);
  const q = await evaluate(`
    return {
      visible: !document.querySelector('#quizResult').hidden,
      title: document.querySelector('#resultTitle').textContent.trim(),
      steps: document.querySelectorAll('#resultList li').length
    };
  `);
  check('quiz result visible', q.visible, true);
  check('quiz result steps', q.steps, 4);
  check('quiz result has budget', /бюджет/.test(q.title), true);

  // ---------- calculators ----------
  for (const tab of ['yield', 'residence', 'school', 'budget']) {
    await evaluate(`document.querySelector('[data-tab="${tab}"]').click(); return 1;`);
    await sleep(200);
    check('tab ' + tab, await evaluate(`return document.querySelector('#tab-${tab}').classList.contains('is-active');`), true);
  }

  const y0 = await evaluate(`return document.querySelector('#yieldNet').textContent;`);
  await evaluate(`const s = document.querySelector('#yieldPrice'); s.value = 320000; s.dispatchEvent(new Event('input',{bubbles:true})); return 1;`);
  await sleep(250);
  const y1 = await evaluate(`return document.querySelector('#yieldNet').textContent;`);
  check('yield recalculates', y0 !== y1, true);

  await evaluate(`const c = document.querySelectorAll('[data-group="mode"] .chip')[2]; c.click(); return 1;`);
  await sleep(250);
  check('yield mode chip recalculates', await evaluate(`return document.querySelector('#yieldGross').textContent;`).then((v) => /\d/.test(v)), true);

  const b0 = await evaluate(`return document.querySelector('#budgetOneTime').textContent;`);
  await evaluate(`const s = document.querySelector('#budgetPrice'); s.value = 240000; s.dispatchEvent(new Event('input',{bubbles:true})); return 1;`);
  await sleep(250);
  check('budget recalculates', (await evaluate(`return document.querySelector('#budgetOneTime').textContent;`)) !== b0, true);

  await evaluate(`document.querySelectorAll('[data-group="family"] .chip')[3].click(); return 1;`);
  await sleep(250);
  check('budget family chip works', await evaluate(`return document.querySelector('#budgetMonthly').textContent;`).then((v) => /\d/.test(v)), true);

  // ---------- modal ----------
  await evaluate(`document.querySelector('[data-open-modal]').click(); return 1;`);
  await sleep(400);
  check('modal opens', await evaluate(`return document.querySelector('#modal').classList.contains('is-open');`), true);
  await evaluate(`
    document.querySelector('#mName').value = 'Тест';
    document.querySelector('#mContact').value = '+7 999 123-45-67';
    document.querySelector('#mConsent').checked = true;
    document.querySelector('#modalForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    return 1;
  `);
  await sleep(500);
  check('modal success', await evaluate(`return !document.querySelector('#modalSuccess').hidden;`), true);
  const card = await evaluate(`return document.querySelector('#leadCard').textContent;`);
  check('lead card: segment', /Сегмент/.test(card), true);
  check('lead card: UTM', /UTM/.test(card), true);
  check('lead card: consent', /Consent/.test(card), true);
  check('lead card: status', /quiz_completed/.test(card), true);
  await evaluate(`document.querySelector('[data-close-modal]').click(); return 1;`);
  await sleep(300);
  check('modal closes', await evaluate(`return !document.querySelector('#modal').classList.contains('is-open');`), true);

  // ---------- validation ----------
  await evaluate(`document.querySelector('[data-open-modal]').click(); return 1;`);
  await sleep(350);
  await evaluate(`document.querySelector('#modalForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})); return 1;`);
  await sleep(300);
  check('form blocks empty submit', await evaluate(`return document.querySelector('#modalSuccess').hidden;`), true);
  await evaluate(`document.querySelector('[data-close-modal]').click(); return 1;`);

  // ---------- mobile nav ----------
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await sleep(500);
  await evaluate(`document.querySelector('#burger').click(); return 1;`);
  await sleep(400);
  check('mobile menu opens', await evaluate(`return document.querySelector('#nav').classList.contains('is-open');`), true);
  await evaluate(`document.querySelector('#burger').click(); return 1;`);
  await sleep(300);

  // ---------- policy modal ----------
  await evaluate(`document.querySelector('[data-open-policy]').click(); return 1;`);
  await sleep(400);
  check('policy opens', await evaluate(`return document.querySelector('#policy').classList.contains('is-open');`), true);
  check('policy has sections', await evaluate(`return document.querySelectorAll('#policy h4').length;`).then((n) => n >= 8), true);
  await evaluate(`document.querySelector('[data-close-policy]').click(); return 1;`);
  await sleep(300);
  check('policy closes', await evaluate(`return !document.querySelector('#policy').classList.contains('is-open');`), true);

  // ---------- fonts ----------
  const fonts = await evaluate(`
    return {
      body: getComputedStyle(document.body).fontFamily,
      h1: getComputedStyle(document.querySelector('.hero__title')).fontFamily
    };
  `);
  check('fonts applied', /Inter/.test(fonts.body) && /Playfair/.test(fonts.h1), true);

  // ---------- errors ----------
  events.forEach((e) => {
    if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') report.consoleErrors.push(e.params.entry.text);
    if (e.method === 'Runtime.exceptionThrown') report.pageErrors.push(e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);
  });

} catch (err) {
  report.pageErrors.push('HARNESS: ' + err.message);
} finally {
  try { chrome.kill(); } catch { /* ignore */ }
}

const failed = report.checks.filter((c) => !c.pass);
console.log(JSON.stringify({
  summary: { total: report.checks.length, passed: report.checks.length - failed.length, failed: failed.length },
  failed,
  consoleErrors: [...new Set(report.consoleErrors)],
  pageErrors: [...new Set(report.pageErrors)],
  checks: report.checks.map((c) => (c.pass ? 'PASS ' : 'FAIL ') + c.name + ' :: ' + JSON.stringify(c.value)),
  screenshots: report.screenshots
}, null, 2));
process.exit(failed.length || report.pageErrors.length ? 1 : 0);
