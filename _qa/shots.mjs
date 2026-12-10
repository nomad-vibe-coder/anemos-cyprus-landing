// Full-page screenshots for visual audit
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE_URL = pathToFileURL(path.join(ROOT, 'index.html')).href;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CDP_PORT = 9460;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-proxy-server',
  '--hide-scrollbars', '--mute-audio', '--allow-file-access-from-files',
  '--remote-debugging-port=' + CDP_PORT, '--remote-allow-origins=*',
  '--user-data-dir=' + path.join(ROOT, '_qa', 'chrome-full'),
  '--window-size=1440,900', PAGE_URL
], { stdio: 'ignore' });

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

  await send('Runtime.enable');
  await send('Page.enable');

  const shots = [
    { n: 'full-1440', w: 1440, h: 900, full: true },
    { n: 'full-390', w: 390, h: 844, full: true }
  ];

  for (const s of shots) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: s.w, height: s.h, deviceScaleFactor: 1, mobile: s.w < 800
    });
    await sleep(900);
    // прогружаем все изображения
    await send('Runtime.evaluate', { expression: `document.querySelectorAll('img[loading="lazy"]').forEach(i=>i.loading='eager'); 1` });
    await sleep(1500);
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    if (r.data) {
      fs.writeFileSync(path.join(ROOT, '_qa', 'shot-' + s.n + '.png'), Buffer.from(r.data, 'base64'));
      console.log('saved shot-' + s.n + '.png');
    } else {
      console.log('failed ' + s.n);
    }
  }
} finally {
  try { chrome.kill(); } catch {}
}
