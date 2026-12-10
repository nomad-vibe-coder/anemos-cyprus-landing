// Accessibility + layout audit
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE_URL = pathToFileURL(path.join(ROOT, 'index.html')).href;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CDP_PORT = 9462;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-proxy-server',
  '--hide-scrollbars', '--allow-file-access-from-files',
  '--remote-debugging-port=' + CDP_PORT, '--remote-allow-origins=*',
  '--user-data-dir=' + path.join(ROOT, '_qa', 'chrome-a11y'),
  '--window-size=1440,900', PAGE_URL
], { stdio: 'ignore' });

let out = {};
try {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`); if (r.ok) break; } catch {}
    await sleep(250);
  }
  await sleep(2500);
  const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && t.url.startsWith('file:'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0; const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result || m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const i = ++id; pending.set(i, resolve);
    ws.send(JSON.stringify({ id: i, method, params }));
    setTimeout(() => { if (pending.has(i)) { pending.delete(i); resolve({}); } }, 20000);
  });
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(function(){${expr}})()`, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval');
    return r.result.value;
  };

  await send('Runtime.enable');
  await sleep(800);

  // --- 1. text clipping inside containers ---
  out.clipped = await evaluate(`
    const bad = [];
    document.querySelectorAll('h1,h2,h3,h4,p,li,span,b,summary,label,button').forEach(el => {
      if (el.children.length > 0 && el.tagName !== 'BUTTON') return;
      if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
        bad.push(el.tagName + '.' + String(el.className).split(' ')[0] + ' | ' + el.textContent.trim().slice(0, 40));
      }
    });
    return bad.slice(0, 15);
  `);

  // --- 2. contrast ratios ---
  out.contrast = await evaluate(`
    function lum(c){
      const m = c.match(/[\\d.]+/g).slice(0,3).map(Number).map(v => {
        v = v/255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4);
      });
      return 0.2126*m[0] + 0.7152*m[1] + 0.0722*m[2];
    }
    function bgOf(el){
      let n = el;
      while (n && n !== document.documentElement) {
        const c = getComputedStyle(n).backgroundColor;
        if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c;
        n = n.parentElement;
      }
      return 'rgb(250,247,241)';
    }
    const targets = ['.section__lead','.note','.footer__disclaimer','.hero__sub','.calc__note','.ticks li','.adv p','.obj__specs li','.footer__col a','.q-opt','.stat span'];
    const res = [];
    targets.forEach(sel => {
      const el = document.querySelector(sel);
      if (!el) { res.push({sel, missing:true}); return; }
      const cs = getComputedStyle(el);
      const l1 = lum(cs.color), l2 = lum(bgOf(el));
      const ratio = (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
      res.push({ sel, ratio: Math.round(ratio*100)/100, size: cs.fontSize });
    });
    return res;
  `);

  // --- 3. mobile tap targets ---
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(600);
  out.tapTargets = await evaluate(`
    const small = [];
    document.querySelectorAll('a, button').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      if (r.height < 40) small.push(el.tagName + '.' + String(el.className).split(' ')[0] + ' h=' + Math.round(r.height) + ' | ' + el.textContent.trim().slice(0,28));
    });
    return small.slice(0, 20);
  `);

  // --- 4. semantics ---
  out.semantics = await evaluate(`
    return {
      h1: document.querySelectorAll('h1').length,
      h1text: (document.querySelector('h1') || {}).textContent,
      imgsNoAlt: [...document.images].filter(i => !i.hasAttribute('alt')).length,
      buttonsNoType: [...document.querySelectorAll('button')].filter(b => !b.getAttribute('type')).length,
      inputsNoLabel: [...document.querySelectorAll('input:not([type=checkbox]), select, textarea')].filter(i => {
        const id = i.id;
        return !(id && document.querySelector('label[for="'+id+'"]')) && !i.closest('label');
      }).length,
      landmarks: {
        header: !!document.querySelector('header'),
        main: !!document.querySelector('main'),
        footer: !!document.querySelector('footer'),
        nav: !!document.querySelector('nav')
      },
      lang: document.documentElement.lang,
      title: document.title,
      desc: (document.querySelector('meta[name=description]') || {}).content?.length || 0
    };
  `);

  // --- 5. z-index / overlap sanity ---
  out.overlaps = await evaluate(`
    const header = document.querySelector('.header').getBoundingClientRect();
    const hero = document.querySelector('.hero__title').getBoundingClientRect();
    return { headerBottom: Math.round(header.bottom), heroTop: Math.round(hero.top), ok: hero.top >= header.bottom - 2 };
  `);

} catch (e) {
  out.error = e.message;
} finally {
  try { chrome.kill(); } catch {}
}
console.log(JSON.stringify(out, null, 2));
