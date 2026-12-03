globalThis.gmRuntime = {eco:false, movePicker:()=>()=>{}, newMatchId:()=>String(Date.now()), saveCareerChange:()=>{}, session:(id,capture,restore,start) => {start(); return () => {};}};
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('go-3d-grandmaster.html','utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];new Function(script);
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
for(const [,id] of script.matchAll(/getElementById\('([^']+)'\)/g))assert(ids.includes(id),id);
assert(!/https?:\/\//i.test(html));
function part(a,b){const i=script.indexOf(a),j=script.indexOf(b,i+1);assert(i>=0&&j>i);return script.slice(i,j)}
const factory=new Function(part('function createGoEngineModule','function createGoAiRunner')+';return createGoEngineModule')(), eng=factory();
const geometry=new Function('const GRID_SPAN=7.4;'+part('  function getGridStep','  // ===================== PROCEDURAL 3D GEOMETRY')+';return {worldXZToIdx,idxToWorldXZ}')();
for(const size of [9,13,19]) for(let i=0;i<size*size;i++) assert.equal(geometry.worldXZToIdx(...geometry.idxToWorldXZ(i,size,false),size),i);
const fov=new Function('aspect','return '+script.match(/const fovy = ([^;]+);/)[1]);
for(const aspect of [.36,.6,.8,1,1.5,2.2,2.8,3.2])for(const [radius,phi] of [[12.6,.52],[12.8,.90],[12.4,.02]])for(const x of [-4.28,4.28])for(const z of [-4.28,4.28]){
 const depth=radius-z*Math.sin(phi)-.1*Math.cos(phi),t=Math.tan(fov(aspect)/2);assert(Math.abs(x/(depth*t*aspect))<1);assert(Math.abs((.1*Math.sin(phi)-z*Math.cos(phi))/(depth*t))<1);
}
const noop=()=>{};const draw=new Proxy({createRadialGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]||noop});
const rect={left:12,top:55,right:372,bottom:405,width:360,height:350};
class E{
 constructor(){this.attrs={};this.dataset={};this.style={setProperty(){}};this.listeners={};this.clientWidth=106;this.offsetHeight=128;this.children=[];const c=new Set();this.classList={add:x=>c.add(x),remove:x=>c.delete(x),toggle:(x,v)=>v?c.add(x):c.delete(x),contains:x=>c.has(x)}}
 addEventListener(k,f){(this.listeners[k]??=[]).push(f)}fire(type,props={}){for(const f of this.listeners[type]||[])f({type,target:this,preventDefault:noop,...props})}click(){if(!this.disabled)this.fire('click')}
 querySelectorAll(){return []}querySelector(){return null}getContext(){return draw}closest(){return null}setAttribute(k,v){this.attrs[k]=v}appendChild(x){this.children.push(x)}
 getBoundingClientRect(){return rect}getClientRects(){return this.style.display==='none'?[]:[rect]}setPointerCapture(){}focus(){}
}
const els=Object.fromEntries(ids.map(id=>[id,new E()])),dirs=['left','right','up','down'].map(step=>Object.assign(new E(),{dataset:{step}})),doc=new E(),win=new E();
Object.assign(doc,{documentElement:new E(),getElementById:id=>els[id],querySelectorAll:s=>s==='[data-step]'?dirs:[],querySelector:s=>s==='.score-hud'?win:Object.values(els).find(e=>e.classList.contains('open')),createElement:()=>new E(),createTextNode:s=>s,hidden:false});
const store=new Map([['go_sz','19'],['go_opp','2p']]);win.parent=win;win.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};win.matchMedia=()=>({matches:true});
const scene={grid:[],placeAnims:[],hoverIdx:-1},render=new Proxy({scene,cam:{},supported:true,...geometry,screenToBoardXZ:(x,y)=>[(x-rect.left-10)*7.4/324-3.7,(y-rect.top-10)*7.4/324-3.7]},{get:(o,k)=>k in o?o[k]:noop});const audio=new Proxy({muted:false},{get:(o,k)=>k in o?o[k]:noop});
const app=part('function initGoGrandmasterApp','  if (document.readyState').replace('  }, startNewGoMatch, showToast);\n}', '  }, startNewGoMatch, showToast);\nreturn {match,startNewGoMatch,startAcademyStage};\n}');
const start=new Function('window','document','navigator','createGoEngineModule','createGoAiRunner','createGoAudioModule','createGoWebGLModule','setTimeout','clearTimeout',app+';return initGoGrandmasterApp("")');
const spoken=[];let announce;
win.speechSynthesis={cancel:noop,speak:u=>spoken.push(u.text)};
globalThis.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
store.set('go_speak_coord','1');
const g=start(win,doc,{},factory,()=>({cancel:noop}),()=>audio,()=>render,
  (fn,ms)=>{if(ms===250)announce=fn;},noop);
const point=(i,n=19)=>({clientX:rect.left+10+(i%n)*324/(n-1),clientY:rect.top+10+Math.floor(i/n)*324/(n-1)});
function fire(type,i,extra={}){els.glCanvas.fire(type,{button:0,pointerId:1,pointerType:'touch',...point(i,g.match.size),...extra})}
function tap(i,extra={}){fire('pointerdown',i,extra);fire('pointerup',i,extra)}
assert.equal(g.match.size,19);assert(!els.aimSteps.hidden);
for(const idx of [0,18,342,360]){tap(idx);assert.equal(scene.hoverIdx,idx);assert(els.loupeLabel.textContent.startsWith(eng.idxToCoord(idx,19)));assert(els.btnConfirmPlace.textContent.includes(eng.idxToCoord(idx,19)));assert(parseInt(els.loupeWrap.style.top)>=0&&parseInt(els.loupeWrap.style.top)+128<=rect.height);}
assert.equal(g.match.moves.length,0);dirs[0].click();assert.equal(scene.hoverIdx,359);announce();
assert.equal(spoken.at(-1).replace(' ',''),eng.idxToCoord(359,19));els.btnConfirmPlace.click();assert.equal(g.match.moves[0].idx,359);assert.equal(g.match.viewPly,1);
tap(359);assert(els.btnConfirmPlace.disabled);assert.match(els.btnConfirmPlace.textContent,/Dolu kesişim/);assert.match(els.loupeLabel.textContent,/Dolu kesişim/);els.btnConfirmPlace.click();assert.equal(g.match.moves.length,1);
fire('pointerdown',22);fire('pointermove',23);fire('pointerup',24);assert.equal(scene.hoverIdx,24);tap(24);assert.equal(g.match.moves[1].idx,24);
fire('pointerdown',46);fire('pointercancel',46);fire('pointerup',46);assert.equal(scene.hoverIdx,-1);assert.equal(g.match.moves.length,2);
fire('pointerdown',30);fire('pointerdown',60,{pointerId:2});fire('pointerup',60,{pointerId:2});fire('pointerup',30);assert.equal(scene.hoverIdx,-1);assert.equal(g.match.moves.length,2);
tap(65);fire('pointerdown',65);fire('pointerup',65,{clientX:-5});assert.equal(scene.hoverIdx,-1);assert.equal(g.match.moves.length,2);
els.navPrev.click();assert.equal(g.match.viewPly,1);assert.equal(eng.importSGF(els.sgfPreview.value).moves.length,1);assert(els.aimSteps.hidden);tap(75);assert.equal(g.match.moves.length,2);els.navLast.click();
els.btnSgf.click();els.btnLoadSgf.click();assert.equal(g.match.moves.length,2);assert.equal(g.match.moves[1].idx,24);
els.btnUndo.click();assert.equal(g.match.moves.length,1);els.btnPass.click();els.btnPass.click();assert(g.match.scoringPhase);
fire('pointerdown',359);fire('pointercancel',359);const wasDead=g.match.deadStones.has(359);tap(359);assert.equal(g.match.deadStones.has(359),!wasDead);els.btnFinishScoring.click();assert(g.match.over);
for(const size of [9,13]){g.startNewGoMatch(size);tap(0);if(size===13){assert.equal(g.match.moves.length,0);els.btnConfirmPlace.click()}assert.equal(g.match.moves[0].idx,0);}
g.startAcademyStage(0);const solution=eng.coordToIdx(g.match.academyStage.solutions[0],g.match.size);tap(solution,{pointerType:'mouse'});assert(g.match.academySolved);
console.log('Standalone script and DOM IDs OK. 611 board intersections mapped; 3 camera presets at 8 aspect ratios fit. Touch corners, loupe, release target, nudge, occupied point, repeat tap, pinch, cancel, off-board release, history SGF, import, undo, pass/scoring and Tsumego passed (mock render/audio/DOM).');
