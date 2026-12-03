'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { spawn } = require('child_process');
const http = require('http');

const workspaceDir = process.env.GM_SOURCE || path.resolve(__dirname, '..');
const baseline = process.env.GM_BASELINE === '1';
const seed = Number(process.env.GM_SEED || 3201);
const scratchDir = process.env.REPORT_DIR || path.join(__dirname, 'results');
fs.mkdirSync(scratchDir, {recursive:true});

const MODULES = [
  { file: 'index.html', prefix: 'index', modalBtn: 'btnOpenCareer', modalId: 'modalCareer', canvasId: 'heroCanvas', isLobby: true },
  { file: 'satranc-3d-grandmaster.html', prefix: 'satranc', modalBtn: 'btnOpenAcademy', modalId: 'modalAcademy', canvasId: 'glCanvas', isLobby: false },
  { file: 'bilardo-3d-grandmaster.html', prefix: 'bilardo', modalBtn: 'btnOpenAcademy', modalId: 'modalAcademy', canvasId: 'glCanvas', isLobby: false },
  { file: 'tavla-3d-grandmaster.html', prefix: 'tavla', modalBtn: 'btnOpenAcademy', modalId: 'modalAcademy', canvasId: 'glCanvas', isLobby: false },
  { file: 'go-3d-grandmaster.html', prefix: 'go', modalBtn: 'btnOpenAcademy', modalId: 'modalAcademy', canvasId: 'glCanvas', isLobby: false },
  { file: 'curling-3d-grandmaster.html', prefix: 'curling', modalBtn: 'btnOpenAcademy', modalId: 'modalAcademy', canvasId: 'glCanvas', isLobby: false },
  { file: 'quoridor-3d-grandmaster.html', prefix: 'quoridor', modalBtn: 'btnOpenAcademy', modalId: 'modalAcademy', canvasId: 'glCanvas', isLobby: false }
];

console.log('Checking seven standalone documents');
for (const m of MODULES) {
  const s = fs.readFileSync(path.join(workspaceDir, m.file), 'utf8');
  assert(!s.includes('TODO'), `Forbidden TODO in ${m.file}`);
  assert(!/https?:\/\//i.test(s), `Forbidden http/https URL in ${m.file}`);
  const scripts = [...s.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
  assert(scripts.length >= 1, `Missing script in ${m.file}`);
  for (const sc of scripts) new Function(sc[1]);

  assert(/<meta\s+name="theme-color"\s+content="#/i.test(s), `Missing theme-color in ${m.file}`);
  assert(/rel="apple-touch-icon"/i.test(s), `Missing apple-touch-icon in ${m.file}`);
  assert(s.includes('prefers-reduced-motion'), `Missing prefers-reduced-motion in ${m.file}`);
  assert(s.includes('btn-txt-lbl'), `Missing .btn-txt-lbl in ${m.file}`);
  assert(s.includes('<kbd>'), `Missing <kbd> shortcut hints in ${m.file}`);
  assert(/max-height:\s*540px/i.test(s), `Missing unified 540px landscape threshold in ${m.file}`);
  assert(/74px\s*\+/i.test(s), `Missing unified 74px safe-area toast clearance in ${m.file}`);
  assert(s.includes('22px 22px 0 0'), `Missing unified 22px bottom-sheet radius in ${m.file}`);
  console.log('[OK] HTML and script audit', m.file);
}

async function runAll7Live() {
  let upgradeRoot=process.env.GM_REFERENCE || workspaceDir;
  const server = http.createServer((req, res) => {
    const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);
    const upgrade=cleanUrl.startsWith('/upgrade/');
    const rel=(upgrade ? cleanUrl.slice(9) : cleanUrl.slice(1)) || 'index.html';
    const full=path.join(upgrade ? upgradeRoot : workspaceDir,rel);
    if (!MODULES.some(m => m.file === rel) && !['sw.js','manifest.webmanifest'].includes(rel) || !fs.existsSync(full)) {
      res.writeHead(404); res.end('Not found'); return;
    }
    res.writeHead(200, { 'Content-Type': rel === 'sw.js' ? 'application/javascript' : rel.endsWith('.webmanifest') ? 'application/manifest+json' : 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(full));
  });
  await new Promise((resolve,reject) => {server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const port = server.address().port;

  const chromeBin = process.env.CHROME_BIN || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'chromium');
  let dbgPort;
  const profileDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'grandmaster-'));


  const proc = spawn(chromeBin, [
    '--headless=new',
    '--remote-debugging-port=0',
    '--user-data-dir=' + profileDir,
    '--window-size=390,844',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--no-first-run',
    'about:blank'
  ], { stdio: 'ignore' });

  let launchError;
  proc.on('error', error => { launchError = error; });
  const wait = (ms) => new Promise(r => setTimeout(r, ms));

  async function getWsUrl() {
    for (let i = 0; i < 30; i++) {
      if (launchError) throw launchError;
      if (proc.exitCode !== null || proc.signalCode) throw Error('Chrome exited: ' + (proc.signalCode || proc.exitCode));
      try {
        dbgPort = Number(fs.readFileSync(path.join(profileDir,'DevToolsActivePort'),'utf8').split('\n')[0]);
        const list = await new Promise((resolve, reject) => {
          http.get(`http://127.0.0.1:${dbgPort}/json/list`, (res) => {
            let b = ''; res.on('data', d => b += d); res.on('end', () => resolve(JSON.parse(b)));
          }).on('error', reject);
        });
        const page = list.find(p => p.type === 'page');
        if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
      } catch (e) {}
      await wait(150);
    }
    throw new Error('DevTools connect timeout');
  }

  try {
    const ws = new WebSocket(await getWsUrl());
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    const metrics = [];
    let seq = 1;
    const pending = new Map();
    let exceptions = [];
    let consoleErrors = [];

    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        exceptions.push(m.params.exceptionDetails);
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        consoleErrors.push(m.params.args);
      }
    };

    function send(method, params = {}) {
      const id = seq++;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {pending.delete(id); reject(Error('Timeout '+method));}, 12000);
        pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});
      });
    }

    async function evalJs(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(r.exceptionDetails));
      return r.result.value;
    }

    async function setViewport(width, height, mobile, scale = 2) {
      await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
      await send('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: scale, mobile,
        screenOrientation: width > height ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 }
      });
      await wait(400);
    }

    async function snap(name) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(scratchDir, name), Buffer.from(shot.data, 'base64'));
    }

    await send('Page.enable');
    await send('Runtime.enable');

    const browser = (await send('Browser.getVersion')).product;
    const sizes = process.env.GM_QUICK === '1' ? [[390,844]] : [[360,640],[390,844],[844,390],[820,1180],[1024,768],[1440,900]];
    if (!baseline) sizes.push([820,1180]);
    await send('Page.addScriptToEvaluateOnNewDocument', {source:`
      let seed = ${seed >>> 0};
      Math.random = () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296);
      try {for(const k of ['gm_mode','go_opp','pl_opp','qu_opp','cu_opp','bg_opp'])localStorage.setItem(k,'2p');} catch {}
      window.__draws = 0;
      for (const GL of [window.WebGLRenderingContext,window.WebGL2RenderingContext]) {
        if (!GL) continue;
        const draw = GL.prototype.drawElements;
        GL.prototype.drawElements = function() { window.__draws++; return draw.apply(this,arguments); };
      }
    `});
    async function activate(selector,touch) {
      const point = await evalJs(`(() => {const el=document.querySelector(${JSON.stringify(selector)});
        if (!el || el.disabled) return null;
        el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();
        return r.width && r.height ? {x:r.x+r.width/2,y:r.y+r.height/2} : null;})()`);
      assert(point,'Unavailable control '+selector);
      if(touch){
        await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      } else {
        for(const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
      }
    }
    async function gameAction(m,touch,standalone=false) {
      if (m.isLobby) {
        await send('Input.dispatchKeyEvent',{type:'keyDown',key:'2',code:'Digit2',windowsVirtualKeyCode:50});
        await send('Input.dispatchKeyEvent',{type:'keyUp',key:'2',code:'Digit2',windowsVirtualKeyCode:50});
        assert(!(await evalJs("document.querySelector('#spotTitle').textContent")).includes('Satranç'));
        return;
      }
      const stored = () => evalJs(`JSON.parse(localStorage.getItem('gm_session_${m.prefix}')).state`);
      if (['satranc','quoridor','tavla'].includes(m.prefix)) {
        if(m.prefix === 'tavla') {await activate('#btnRollDice',touch);await wait(800);}
        await activate('#keyboardMove summary',touch);await wait(80);
        await activate('#keyboardMove button',touch);await wait(150);
        if(standalone){
          const selector=m.prefix==='tavla'?'#btnUndoStep':'#navPrev';
          assert(await evalJs(`!document.querySelector('${selector}').disabled`),'Move feedback unavailable');
          return;
        }
        const state=await stored();
        assert(m.prefix==='satranc'?state.moves.length:m.prefix==='quoridor'?state.records.length:state.game.playedSteps.length || state.game.turnHistory.length,'Move was not recorded');
      } else if(m.prefix==='go') {
        await activate('#btnPass',touch);await wait(100);
        if (standalone) assert(await evalJs("!document.querySelector('#navPrev').disabled"));
        else assert.equal((await stored()).moves.at(-1).idx,-1);
      } else {
        await evalJs('document.activeElement.blur()');
        await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});
        await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
        let count=0;
        for(let i=0;i<120 && !count;i++) {
          await wait(250);
          if(standalone){
            count=await evalJs("document.querySelectorAll('#shotStrip button').length");
          } else {
            const state=await stored();
            count=(m.prefix==='curling'?state.match.shotHistory:state.table.shotHistory).length;
          }
        }
        assert(count,'Shot did not settle');
      }
    }
    async function chooseResume() {
      await evalJs("document.querySelector('.gm-resume button:not(:disabled)')?.click()");
    }
    async function assertScene(m) {
      const state = await evalJs(`(() => {
        const c=document.getElementById('${m.canvasId}');
        const gl=c && (c.getContext('webgl2') || c.getContext('webgl'));
        return {live:Boolean(gl && !gl.isContextLost() && c.width && c.height && window.__draws),width:document.documentElement.scrollWidth,
          position:document.querySelector('.score-hud,.stage-controls,.spot-title')?.innerText};
      })()`);
      assert(state.live, m.file+' WebGL did not draw'); return state;
    }
    const report = path.join(scratchDir,'browser.json');
    function record(result) {
      metrics.push(result);
      fs.writeFileSync(report,JSON.stringify({browser,seed,version:baseline?'reference':'candidate',input:'CDP keyboard, touch and DOM',metrics},null,2));
    }
    for (const m of MODULES) {
      const url = `http://127.0.0.1:${port}/${m.file}`;
      for (const [width,height] of sizes) {
        const result={file:m.file,width,height,sha256:require('crypto').createHash('sha256').update(fs.readFileSync(path.join(workspaceDir,m.file))).digest('hex')};
        exceptions=[]; consoleErrors=[];
        try {
          const touch=width<1000;
          await setViewport(width,height,touch,touch?2:1);
          await send('Page.navigate',{url}); await wait(1200);
          await evalJs("document.querySelector('.gm-resume button:last-child')?.click()");
          await wait(350);
          const state=await assertScene(m);
          result.position=state.position;
          assert(state.width<=width,'Overflow '+state.width);
          result.loadMs=await evalJs("performance.getEntriesByType('navigation')[0].loadEventEnd");
          const modal=JSON.stringify(m.modalId);
          const button=JSON.stringify(m.modalBtn);
          await evalJs(`document.getElementById(${button}).focus(); document.getElementById(${button}).click()`);
          await wait(240);
          assert(await evalJs(`document.getElementById(${modal}).classList.contains('open')`));
          if(width===390) {
            const xy=await evalJs(`(() => {const zone=document.querySelector('#${m.modalId} .sheet-drag-zone,#${m.modalId} .modal-header');const r=zone.getBoundingClientRect();return {x:r.left+r.width*.45,y:r.top+r.height*.5}})()`);
            for(const [type,dy] of [['touchStart',0],['touchMove',60],['touchMove',125],['touchEnd',125]]) {
              await send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:xy.x,y:xy.y+dy,id:1}]});await wait(40);
            }
          } else {
            await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',windowsVirtualKeyCode:27});
            await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',windowsVirtualKeyCode:27});
          }
          await wait(200);
          assert(await evalJs(`!document.getElementById(${modal}).classList.contains('open')`),'Modal dismissal');
          await snap(m.prefix+'-'+width+'x'+height+'.png');
          if (!baseline) await gameAction(m,touch);
          assert.equal(exceptions.length,0,JSON.stringify(exceptions));assert.equal(consoleErrors.length,0,JSON.stringify(consoleErrors));
          result.status='passed';
        } catch(error) {
          result.status='failed';result.error=String(error);
          result.position = await evalJs(`(() => {try {return JSON.parse(localStorage.getItem('gm_session_${m.prefix}')) || document.body.innerText.slice(0,1000);}
            catch {return document.body.innerText.slice(0,1000);}})()`).catch(()=>result.position);
        }
        record(result);
        console.log(result.status,m.file,width,height,result.error||'');
      }
      if (!baseline) {
        exceptions=[];consoleErrors=[];
        const check={file:m.file,flow:'recovery'};
        try {
          const lost=await evalJs(`(() => {const c=document.getElementById('${m.canvasId}');const gl=c.getContext('webgl2')||c.getContext('webgl'); const ext=gl.getExtension('WEBGL_lose_context');if(!ext)return false;window.__draws=0;ext.loseContext();setTimeout(()=>ext.restoreContext(),120);return true;})()`);
          assert(lost,'Context loss extension unavailable');await wait(800);await assertScene(m);
          await evalJs("navigator.serviceWorker.ready.then(()=>true)");
          await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
          await send('Page.reload',{ignoreCache:false});await wait(900);
          // Read the snapshot flushed by pagehide, before accepting the resume dialog.
          const stateBefore = m.isLobby ? null : await evalJs(`JSON.parse(localStorage.getItem('gm_session_${m.prefix}')).state`);
          await chooseResume();await wait(150);await assertScene(m);
          if (stateBefore) {
            const resumed=await evalJs(`JSON.parse(localStorage.getItem('gm_session_${m.prefix}')).state`);
            const turns = state => state.moves || state.records || state.table?.shotHistory || state.match?.shotHistory || state.game?.playedSteps;
            if(m.prefix==='satranc' && stateBefore.moves.at(-1)?.analysisComplete===false){
              assert.equal(resumed.moves.length,stateBefore.moves.length);
              assert.deepEqual(resumed.moves.slice(0,-1),stateBefore.moves.slice(0,-1));
              for(const key of ['uci','move','fenBefore','fenAfter','sanTr','side','moveNum']){
                assert.deepEqual(resumed.moves.at(-1)[key],stateBefore.moves.at(-1)[key],key);
              }
            } else assert.deepEqual(turns(resumed),turns(stateBefore),'Offline match history');
          }
          await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
          for(const standalone of [require('url').pathToFileURL(path.join(workspaceDir,m.file)).href,'data:text/html;base64,'+fs.readFileSync(path.join(workspaceDir,m.file)).toString('base64')]){
            await send('Page.navigate',{url:standalone});await wait(1000);await chooseResume();await assertScene(m);await gameAction(m,false,true);
          }
          assert.equal(exceptions.length,0,JSON.stringify(exceptions));assert.equal(consoleErrors.length,0,JSON.stringify(consoleErrors));
          check.status='passed';
        } catch(error){check.status='failed';check.error=String(error);}
        finally {await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});}
        record(check);
      }
    }
    if (process.env.GM_REFERENCE) {
      const url=`http://127.0.0.1:${port}/upgrade/index.html`;
      await send('Page.navigate',{url});await wait(900);
      const activeCache=()=>evalJs("navigator.serviceWorker.ready.then(async r=>(await caches.keys()).find(k=>k.startsWith('grandmaster:'+r.scope+':')))");
      const oldCache=await activeCache();assert(oldCache);
      const registrationScope=await evalJs("navigator.serviceWorker.ready.then(r=>r.scope)");
      assert.equal(registrationScope,new URL('.',url).href);
      await evalJs("localStorage.setItem('gm_upgrade_fixture','saved')");
      upgradeRoot=workspaceDir;
      await evalJs(`(async()=>{
        const registration=await navigator.serviceWorker.ready;
        const previous=navigator.serviceWorker.controller;
        if(!previous)throw Error('Missing previous controller');
        await registration.update();
        if(navigator.serviceWorker.controller!==previous)return true;
        return new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('Release did not activate in the open tab')),20000);
          navigator.serviceWorker.addEventListener('controllerchange',()=>{
            clearTimeout(timer);resolve(true);
          },{once:true});
        });
      })()`);
      const newCache=await activeCache();assert(newCache && newCache!==oldCache);
      await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
      await send('Page.reload',{ignoreCache:false});await wait(900);
      const deployedHash = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(workspaceDir,'index.html'))).digest('hex');
      const offlineHash = await evalJs(`fetch(location.href).then(r=>r.arrayBuffer()).then(b=>crypto.subtle.digest('SHA-256',b)).then(b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join(''))`);
      assert.equal(offlineHash,deployedHash,'Updated offline page bytes');
      assert.equal(await evalJs("localStorage.getItem('gm_upgrade_fixture')"),'saved');
      record({flow:'reference to candidate offline cache upgrade',status:'passed'});
    }
    ws.close();
    assert(metrics.every(row => row.status === 'passed'), 'See '+report);
  } finally {
    if (proc.exitCode === null && !proc.signalCode && proc.pid) {
      const done = new Promise(resolve => proc.once('exit',resolve));proc.kill();await done;
    }
    server.close();
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

runAll7Live().catch((err) => {
  console.error(err);
  process.exit(1);
});
