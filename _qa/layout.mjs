import path from 'node:path'; import { spawn } from 'node:child_process'; import { pathToFileURL } from 'node:url';
const ROOT = process.cwd(); const CP = 9466;
const URL_ = pathToFileURL(path.join(ROOT,'index.html')).href;
const chrome = spawn("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", ["--headless=new","--disable-gpu","--no-proxy-server","--remote-debugging-port="+CP,"--remote-allow-origins=*","--user-data-dir="+path.join(ROOT,'_qa','cp4'),"--window-size=1440,900",URL_],{stdio:"ignore"});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:"+CP+"/json/version");if(r.ok)break;}catch(e){} await sleep(250);}
await sleep(2000);
const list=await(await fetch("http://127.0.0.1:"+CP+"/json/list")).json();
const page=list.find(t=>t.type==="page"&&t.url.startsWith("file:"));
const ws=new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r=>{ws.onopen=r;});
let id=0;const pend=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m.result||m);pend.delete(m.id);}};
const send=(method,params={})=>new Promise(res=>{const i=++id;pend.set(i,res);ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pend.has(i)){pend.delete(i);res({});}},15000);});
const ev=async expr=>{const r=await send("Runtime.evaluate",{expression:`(function(){${expr}})()`,returnByValue:true});return r.result?.value ?? ("ERR: "+(r.exceptionDetails?.exception?.description||""));};
await send("Runtime.enable");

for (const vp of [[1440,900],[1280,600],[1024,768],[820,1180],[390,844],[360,640]]) {
  await send("Emulation.setDeviceMetricsOverride",{width:vp[0],height:vp[1],deviceScaleFactor:1,mobile:vp[0]<800});
  await sleep(500);
  const r = await ev(`
    const hero = document.querySelector('.hero');
    const hb = hero.getBoundingClientRect();
    const badges = document.querySelector('.hero__badges').getBoundingClientRect();
    const cards = (sel) => { const g=[...document.querySelectorAll(sel)]; return g.length ? g.map(c=>Math.round(c.getBoundingClientRect().height)) : []; };
    return JSON.stringify({
      heroH: Math.round(hb.height),
      heroOverflow: Math.round(badges.bottom - hb.bottom),
      seg: cards('.seg'), obj: cards('.obj'), adv: cards('.adv'), rev: cards('.rev'),
      scrollW: document.documentElement.scrollWidth,
      vw: document.documentElement.clientWidth
    });
  `);
  console.log(vp.join('x'), r);
}
chrome.kill(); process.exit(0);
