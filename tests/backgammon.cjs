globalThis.gmRuntime = {eco:false, movePicker:()=>()=>{}, newMatchId:()=>String(Date.now()), saveCareerChange:()=>{}, session:(id,capture,restore,start) => {start(); return () => {};}};
const fs=require('node:fs'), assert=require('node:assert/strict');
const html=fs.readFileSync('tavla-3d-grandmaster.html','utf8'), script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
new Function(script);assert(!/https?:\/\//.test(html));
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
for(const [,id] of script.matchAll(/getElementById\('([^']+)'\)/g)) assert(ids.includes(id),id);
const factory=new Function(script.slice(script.indexOf('function createBackgammonEngineModule'),script.indexOf('function createBgAiRunner'))+';return createBackgammonEngineModule')();
const eng=factory(), initial=eng.createInitialState();
assert.equal(eng.computePipCounts(initial).pipW,167);
for (const side of [eng.WHITE,eng.BLACK]) for(let d=1;d<7;d++)for(let j=1;j<7;j++){
 const gen=eng.generateLegalTurnSequences(initial,side,d,j);assert.equal(gen.maxDiceUsable,d===j?4:2);
 for(const step of gen.uniqueSequences[0].steps)assert(step.die===d||step.die===j);
}
console.log('All 72 opening dice/side combinations and offline HTML references passed.');
class Element {
 constructor(){const c=new Set();this.classList={contains:x=>c.has(x),add:x=>c.add(x),remove:x=>c.delete(x),toggle:(x,v)=>v?c.add(x):c.delete(x)};
 this.style={setProperty(){}};this.listeners={};this.attrs={};this.children=[];}
 addEventListener(k,f){(this.listeners[k]??=[]).push(f)} fire(type,args={}){for(const f of this.listeners[type]||[])f({type,target:this,preventDefault(){},...args})}
 click(){this.fire('click')}closest(){return null}focus(){}setPointerCapture(){}getClientRects(){return this.style.display==='none'?[]:[1]}
 appendChild(x){this.children.push(x)}setAttribute(k,v){this.attrs[k]=v}getBoundingClientRect(){return {width:0,height:0}}querySelectorAll(){return []}
}
const els=Object.fromEntries(ids.map(id=>[id,new Element()])),shell=new Element(),tablet=new Element();tablet.matches=true;
const doc=new Element();Object.assign(doc,{documentElement:new Element(),getElementById:id=>els[id],querySelector:s=>s==='.app-shell'?shell:Object.values(els).find(el=>el.classList.contains('open')),createTextNode:s=>s,createElement:()=>new Element(),hidden:false});
const win=new Element(),stored=new Map([['bg_opp','2p']]);
Object.assign(win,{matchMedia:()=>tablet,localStorage:{getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)},crypto:{getRandomValues:a=>a.fill(1)}});
win.parent=win;
const noop=()=>{},dummy=new Proxy({},{get:()=>noop}), scene={state:initial,dice:[{},{}],checkerAnims:[]},render=new Proxy({supported:true,scene,cam:{},setCameraPreset:p=>render.preset=p,screenToBoardXZ:(x,y)=>[x,y],worldXZToLocation:(x)=>x,getCheckerSlot3D:()=>({x:0,y:0,z:0})},{get:(o,k)=>k in o?o[k]:noop});
let timers=[]; function later(cb,ms){timers.push({cb,ms});return timers.length} function run(ms){const i=timers.findIndex(t=>t.ms===ms);assert(i>=0,'missing timer '+ms);timers.splice(i,1)[0].cb()}
const app=script.slice(script.indexOf('function initBgGrandmasterApp'),script.indexOf("  if (document.readyState"));
const get=new Function('window','document','navigator','createBackgammonEngineModule','createBgAiRunner','createBgAudioModule','createBgWebGLModule','setTimeout','clearTimeout','setInterval','clearInterval',app.replace('  }, startNewMatchSeries, showToast);\n}', '  }, startNewMatchSeries, showToast);\nreturn {game, executeHumanSteps, refreshTelemetryAndHud, promptCubeResponse, startAcademyStage};\n}')+';return initBgGrandmasterApp("")');
const test=get(win,doc,{},factory,()=>({cancel:noop,solve:async()=>null}),()=>dummy,()=>render,later,noop,later,noop);
const {game}=test;
assert(shell.classList.contains('face-to-face')); assert.equal(render.preset,'top2d');els.tabletopToggle.click();assert(!shell.classList.contains('face-to-face'));els.tabletopToggle.click();
els.btnOfferCube.click();assert.equal(game.phase,'cube_prompt');assert(shell.inert);assert.equal(game.cubeValue,1);assert(els.modalCube.classList.contains('opposite-seat'));
win.fire('keydown',{key:'Escape'});assert(els.modalCube.classList.contains('open'));
els.btnCubeTake.click();els.btnCubeTake.click();assert.equal(game.cubeValue,2);assert.equal(game.cubeOwner,eng.BLACK);assert(!shell.inert);assert.equal(game.phase,'pre_roll');assert.equal(game.turnSide,eng.WHITE);
els.btnRollDice.fire('pointerdown',{isPrimary:true,button:0});els.btnRollDice.fire('pointercancel');assert.equal(game.phase,'pre_roll');els.btnRollDice.click();els.btnRollDice.click();assert.equal(game.phase,'rolling');run(660);
assert.equal(game.phase,'moving');const move=game.legalGen.uniqueSequences[0].steps[0];
function tap(n){els.glCanvas.fire('pointerdown',{pointerId:1,clientX:n,clientY:0});els.glCanvas.fire('pointerup',{pointerId:1,clientX:n,clientY:0})}
tap(move.from);tap(move.to);assert.equal(game.playedSteps.length,1);els.btnUndoStep.click();assert.equal(game.playedSteps.length,0);
test.executeHumanSteps(game.legalGen.uniqueSequences[0].steps);run(340);
assert.equal(game.turnSide,eng.BLACK);assert.equal(game.phase,'pre_roll');assert.equal(els.btnOfferCube.textContent,'4× Vido Çek');els.btnOfferCube.click();assert(!els.modalCube.classList.contains('opposite-seat'));els.btnCubeDrop.click();els.btnCubeDrop.click();assert.equal(game.matchScores[1],2);assert.equal(game.matchScores[0],0);assert(game.over);run(1500);assert.equal(game.cubeValue,1);
tablet.matches=false;tablet.fire('change');assert(!shell.classList.contains('face-to-face'));
test.startAcademyStage(0);assert(!shell.classList.contains('face-to-face'));
console.log('App startup, seating, take/redouble/drop, score, double activation, dice cancellation, checker selection/move/undo, turn handoff and Academy passed (mock graphics/audio).');
els.btnStartSeries.click();els.btnRollDice.click();
els.btnStartSeries.click();run(660);assert.equal(game.phase,'pre_roll');
game.opponent='ai';game.turnSide=eng.BLACK;test.promptCubeResponse(eng.evaluateDoublingDecision(initial,eng.BLACK));
els.btnCubeTake.click();assert.equal(game.cubeOwner,eng.WHITE);run(450);assert.equal(game.phase,'rolling');
console.log('Restart cancels pending roll; AI retains its turn after a take.');
const fov=new Function('aspect','return '+script.match(/const fovy = ([^;]+);/)[1]);
for(const aspect of [.36,.55,.8,1,1.33,1.6,2.2,3.2])for(const [radius,tilt] of [[13,.56],[12.2,.96],[12.8,.02]])for(const x of [-4.38,5.04])for(const z of [-3.58,3.58])for(const y of [-.34,.25]){
const depth=radius-z*Math.sin(tilt)-y*Math.cos(tilt);const t=Math.tan(fov(aspect)*.5);assert(Math.abs((x-.34)/(depth*t*aspect))<1);assert(Math.abs((y*Math.sin(tilt)-z*Math.cos(tilt))/(depth*t))<1);
}
console.log('All case corners visible at 8 aspect ratios in 3 camera presets.');

// Two bar entries with double ones still leave two playable ones.
for (const side of [eng.WHITE, eng.BLACK]) {
 const point = n => side === eng.WHITE ? n : 25 - n;
 const state = eng.createCustomState({barW:side===eng.WHITE?2:0, barB:side===eng.BLACK?2:0,
   pts:{[point(23)]:-side,[point(2)]:13*side,[point(10)]:-14*side}});
 const target = point(23);
 let count = 0;
 const rolls = new Set();
 for (let a=1;a<=6;a++) for (let b=1;b<=6;b++) {
   // Explore both die orders without engine sequence deduplication or double pruning.
   const ends=[];
   function explore(board,dice,used,hit) {
     const moves=dice.length ? eng.getLegalStepsForDie(board,side,dice[0]) : [];
     if (!moves.length) { ends.push({used,hit});return; }
     for(const move of moves){
       const next=eng.cloneState(board);eng.applyStepInPlace(next,side,move);
       explore(next,dice.slice(1),used.concat(move.die),hit || (move.hit && move.to===target));
     }
   }
   if (a===b) explore(state,[a,a,a,a],[],false);
   else { explore(state,[a,b],[],false);explore(state,[b,a],[],false); }
   const max=Math.max(...ends.map(e=>e.used.length));
   const requireHigh=max===1 && ends.some(e=>e.used[0]===Math.max(a,b));
   if(ends.some(e=>e.hit && e.used.length===max && (!requireHigh || e.used[0]===Math.max(a,b)))) {
     count++;rolls.add(Math.min(a,b)+'–'+Math.max(a,b));
   }
 }
 const map=eng.computeXRayRiskMap(state,side);
 assert.deepEqual(new Set((side===eng.WHITE?map.hitRollsB:map.hitRollsW)[target]),rolls);
 assert.equal((side===eng.WHITE?map.hitRiskB:map.hitRiskW)[target],count);
}

// Separate white-perspective rules oracle. Enumerate both orders and all four
// copies of a double, including moves enabled by a previous entry or capture.
function referenceTurns(state, a, b) {
  const key = board => [board.barW,board.barB,board.offW,...board.pts].join('/');
  const ends = [];
  function walk(board, dice, used) {
    const die = dice[0];
    const sources = board.barW ? [25] : Array.from({length:24},(_,i)=>i+1).filter(i=>board.pts[i]>0);
    let moved = false;
    for (const from of sources) {
      if (!die) break;
      const to = from - die;
      if (to > 0 && board.pts[to] < -1) continue;
      if (to <= 0 && (sources.some(p=>p>6) || (to<0 && sources.some(p=>p>from)))) continue;
      const next = {...board,pts:Array.from(board.pts)};
      if (from===25) next.barW--; else next.pts[from]--;
      if (to<=0) next.offW++;
      else {
        if (next.pts[to]===-1) {next.pts[to]=0;next.barB++;}
        next.pts[to]++;
      }
      walk(next,dice.slice(1),used.concat(die));
      moved = true;
    }
    if (!moved) ends.push({used,key:key(board)});
  }
  for (const dice of a===b ? [[a,a,a,a]] : [[a,b],[b,a]]) walk(state,dice,[]);
  const length = Math.max(...ends.map(row=>row.used.length));
  let legal = ends.filter(row=>row.used.length===length && length>0);
  if (length===1 && legal.some(row=>row.used[0]===Math.max(a,b))) legal=legal.filter(row=>row.used[0]===Math.max(a,b));
  return {length,keys:new Set(legal.map(row=>row.key)),key};
}
for (const board of [initial,eng.createCustomState({barW:2,pts:{2:13,23:-1,24:-2,11:-12}}),
    eng.createCustomState({pts:{1:2,3:2,5:3,6:2,20:-15},offW:6})]) {
  for (let a=1;a<=6;a++) for (let b=1;b<=6;b++) {
    const ref=referenceTurns(board,a,b), turns=eng.generateLegalTurnSequences(board,eng.WHITE,a,b);
    assert.equal(turns.maxDiceUsable,ref.length);
    assert.deepEqual(new Set(turns.uniqueSequences.map(row=>ref.key(row.endState))),ref.keys);
  }
}
console.log('Independent opening, bar and bear-off oracle matched all 108 ordered rolls.');
