'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const runtime = fs.readFileSync('scripts/offline-runtime.js','utf8');
const html = fs.readFileSync('index.html','utf8');
function environment(values) {
  const notices=[],listeners={},dialogs=[];
  function element() {
    return {children:[],append(...items){this.children.push(...items);},addEventListener(){},showModal(){dialogs.push(this);},remove(){}};
  }
  const store = {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const window = {addEventListener:(k,cb)=>listeners[k]=cb}; window.parent=window;
  const document = {addEventListener(){},createElement:element,body:element()};
  const api = vm.runInNewContext(runtime+'\ngmRuntime',{window,document,localStorage:store,crypto,navigator:{},ArrayBuffer,Set});
  return {api,dialogs,store,notices,notify:msg=>notices.push(msg),listeners};
}
async function sessions() {
  const values=new Map(),a=environment(values),b=environment(values);
  let board={moves:[1]},restored;
  const first=a.api.session('test',()=>board,()=>assert.fail(),()=>{},a.notify);
  const second=b.api.session('test',()=>restored,s=>restored=s,()=>assert.fail(),b.notify);
  b.dialogs[0].children[1].onclick();
  assert.deepEqual(Array.from(restored.moves),[1]);
  board={moves:[1,2]};first();restored.moves.push(3);second();
  assert.equal(b.notices.length,1);assert.deepEqual(JSON.parse(values.get('gm_session_test')).state.moves,[1,2]);
  board=null;a.listeners.pagehide();assert.deepEqual(JSON.parse(values.get('gm_session_test')).state.moves,[1,2]);
  for (const invalid of ['{','{"version":9,"game":"test","state":{}}']) {
    values.set('gm_session_test',invalid);const c=environment(values);
    c.api.session('test',()=>({}),()=>assert.fail(),()=>assert.fail(),c.notify);
    assert(c.dialogs[0].children[1].disabled);assert.equal(values.get('gm_session_test'),invalid);
  }
  const q=environment(new Map());q.store.setItem=()=>{throw Error('QuotaExceededError');};
  q.api.session('demo',()=>({}),()=>{},()=>{},q.notify);assert.equal(q.notices.length,1);
  const rec={elo:1500,matches:0,wins:0,puzzlesSolved:[],badges:[]};
  const result={...rec,elo:1520,matches:1,wins:1};
  await a.api.saveCareerChange('chess',rec,result,'match-1',a.notify);
  await b.api.saveCareerChange('chess',rec,result,'match-1',b.notify);
  const lesson={...rec,elo:1512,puzzlesSolved:['lesson']};
  await a.api.saveCareerChange('chess',rec,lesson,null,a.notify);
  await b.api.saveCareerChange('chess',rec,lesson,null,b.notify);
  const saved=JSON.parse(values.get('gm_career_v2')).chess;
  assert.equal(saved.elo,1532);assert.equal(saved.matches,1);assert.equal(saved.wins,1);
}
async function passports() {
  const ids=['chess','pool','backgammon','go','curling','quoridor'];
  const normal=html.slice(html.indexOf('  function normalizeGameCareer('),html.indexOf('  function loadUnifiedCareer()'));
  const validate=html.slice(html.indexOf('  function validatePassport('),html.indexOf("  document.getElementById('careerFile')"));
  const existing=Object.fromEntries(ids.map(id=>[id,{elo:1600,matches:3}]));
  const parse=new Function('LABS','todayKey','loadUnifiedCareer',normal+validate+'return validatePassport')(ids.map(id=>({id})),'2026-12-02',()=>structuredClone(existing));
  for(const version of ['gm_passport_v2','gm_passport_v3'])assert.equal(parse({version,career:existing}).career.go.elo,1600);
  assert.equal(parse({go:{elo:1800}}).career.pool.elo,1600);
  for (const invalid of [{version:'future',career:existing},{go:{elo:'1500'}},{version:'gm_passport_v2',career:{go:{elo:1200}}},{go:{elo:1400,matches:-1}},{go:{elo:1400,badges:{}}}]) assert.throws(()=>parse(invalid));
  const begin=html.indexOf('  if (btnImportCareer)');
  const end=html.indexOf('  // Offline Download', begin);
  const handler=html.slice(begin,end);
  const values=new Map([['gm_career_v2',JSON.stringify(existing)],['gm_hub_stats_v1','{}']]);
  const notices=[],box={style:{display:'block'}};
  let quota=false,click;
  const store={getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k),setItem:(k,v)=>{
    if(quota && k==='gm_hub_stats_v1')throw Error('QuotaExceededError');values.set(k,v);
  }};
  const noop=()=>{};
  vm.runInNewContext(handler,{btnImportCareer:{addEventListener:(_,fn)=>click=fn},el:{careerJsonBox:box},
    showToast:t=>notices.push(t),validatePassport:parse,gmRuntime:{careerLock:fn=>fn()},window:{localStorage:store},
    loadUnifiedCareer:()=>JSON.parse(values.get('gm_career_v2')),loadHubStats:()=>({}),updateCareerRibbonAndModal:noop,
    renderCardsGrid:noop,selectLab:noop,selectedIdx:0,audio:{playTrophyFanfare:noop},careerMap:{},hubStats:{}});
  box.value='{"version":"future"}'; await click();
  assert.equal(values.get('gm_career_v2'),JSON.stringify(existing));
  const backup={version:'gm_passport_v3',career:{...existing,go:{elo:1930,matches:8,wins:5}},
    hub:{favs:{go:true},plays:{go:8},playedToday:{},dayKey:'2026-12-02'}};
  quota=true;box.value=JSON.stringify(backup);await click();
  assert.equal(values.get('gm_career_v2'),JSON.stringify(existing));assert.equal(values.get('gm_hub_stats_v1'),'{}');
  quota=false;await click();assert.equal(JSON.parse(values.get('gm_career_v2')).go.elo,1930);
  assert.deepEqual(JSON.parse(values.get('gm_hub_stats_v1')),backup.hub);

}
function chessResume() {
  const source=fs.readFileSync('satranc-3d-grandmaster.html','utf8');
  const begin=source.indexOf("  saveSession = gmRuntime.session('satranc'");
  const end=source.indexOf('}, startNewGame, showToast);',begin)+'}, startNewGame, showToast);'.length;
  const noop=()=>{};
  const match={}, searches=[];
  let restore;
  vm.runInNewContext(source.slice(begin,end),{
    gmRuntime:{session:(_id,_capture,fn)=>{restore=fn;}},
    eng:{moveToUci:()=> 'b1a3'},liveBoard:{side:-1,loadFEN:()=>true,genLegalMoves:()=>[9217],makeMove:noop},
    renderer:{setCameraPreset:noop},performance,isBottomWhite:()=>true,syncViewToPly:noop,
    startNewGame:noop,showToast:noop,match,schedulePostMoveSearch:rec=>searches.push(rec)
  });
  for(const [mode,analysis,count] of [
    ['2p',{analysisComplete:true,pvSanList:[]},0],
    ['2p',{analysisComplete:false},1],
    ['2p',{pvSanList:['d5']},0],
    ['2p',{pvSanList:[]},1],
    ['ai',{analysisComplete:true},1]
  ]){
    searches.length=0;
    const saved={mode,humanSide:1,startFen:'startpos',moves:[{move:9217,uci:'b1a3',...analysis}]};
    const history=JSON.stringify(saved.moves);
    restore(saved);
    assert.equal(searches.length,count);
    assert.equal(JSON.stringify(match.moves),history);
  }
}
async function updateNotice() {
  const listeners={},buttons=[];
  let reloads=0,checks=0;
  const context={
    window:{addEventListener(){},setInterval(){}},location:{reload(){reloads++;}},
    navigator:{serviceWorker:{
      controller:null,addEventListener:(name,fn)=>{listeners[name]=fn;},
      register:async(url,options)=>{
        assert.equal(url,'./sw.js');assert.equal(options.updateViaCache,'none');
        return {active:{},update:async()=>{checks++;}};
      }
    }},performance,document:{hidden:false,addEventListener(){},createElement:()=>({style:{}}),
      body:{append:b=>buttons.push(b)}}
  };
  context.window.top=context.window;
  const start=runtime.indexOf('  function registerOfflineUpdates()');
  vm.runInNewContext(runtime.slice(start,runtime.indexOf('  function setupControls()',start))+';registerOfflineUpdates()',context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(checks,1);
  for(let i=0;i<3;i++){
    context.navigator.serviceWorker.controller={};
    listeners.controllerchange();
    assert.equal(buttons.length,i===0?0:1);
    assert.equal(reloads,0);
  }
  buttons[0].onclick();assert.equal(reloads,1);
}
async function pwa() {
  const hooks={},storage=new Map();
  const scope='https://example.test/grandmaster/';
  const caches={async open(name){if(!storage.has(name))storage.set(name,new Map());const m=storage.get(name);return {put:(u,r)=>m.set(u,r),match:u=>m.get(u)?.clone()};},
    keys:async()=>Array.from(storage.keys()),delete:async k=>storage.delete(k)};
  let mixed=false;
  let activations=0;
  let network='online',lastPageRequest;
  const fetch=async (url,options)=>{
    if (typeof url !== 'string') {
      lastPageRequest={url:url.url,cache:options.cache};
      if(network==='offline')throw TypeError('offline');
      if(network==='error')return new Response('Unavailable',{status:503});
      return new Response('new deployment');
    }
    const asset=new URL(url),file=asset.pathname.split('/').pop();
    const bytes=fs.readFileSync(file);
    assert.equal(asset.searchParams.get('v'),crypto.createHash('sha256').update(bytes).digest('hex'));
    return new Response(mixed && file==='index.html'?'old':bytes);
  };
  const self={registration:{scope},skipWaiting:async()=>{activations++;},clients:{claim:async()=>{}},addEventListener:(k,f)=>hooks[k]=f};
  vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,URL,caches,fetch,crypto,Uint8Array});
  const fire=k=>new Promise((resolve,reject)=>hooks[k]({waitUntil:p=>p.then(resolve,reject)}));
  storage.set('grandmaster:'+scope+':prior',new Map());mixed=true;
  await assert.rejects(fire('install'));assert.equal(storage.size,1);assert.equal(activations,0);
  mixed=false;await fire('install');assert.equal(activations,1);assert.equal(storage.size,2);await fire('activate');assert.equal(storage.size,1);
  for(const file of ['', ...fs.readdirSync('.').filter(f=>f.endsWith('.html'))]) {
    const url=scope+file+'?source=home';
    const navigate=()=>new Promise(resolve=>hooks.fetch({request:{url,method:'GET',mode:'navigate'},respondWith:resolve}));
    network='online';
    assert.equal(await (await navigate()).text(),'new deployment');
    assert.deepEqual(lastPageRequest,{url,cache:'no-store'});
    for (network of ['offline','error']) {
      assert.equal(await (await navigate()).text(),fs.readFileSync(file || 'index.html','utf8'));
    }
  }
}
(async()=>{await sessions();chessResume();await passports();await updateNotice();await pwa();console.log('Resume, shot boundary, quota, concurrent saves, duplicate awards, legacy and malformed passports, mixed release rejection and offline cache fixtures passed.');})().catch(e=>{console.error(e);process.exitCode=1;});
