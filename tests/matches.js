'use strict';
// Run the actual app initialization, checkpoint and resume handlers with an in-memory DOM and renderer.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const noop = () => {};
function stub(values={}) {return new Proxy(values,{get:(o,k)=>k in o?o[k]:noop});}
function element() {
  const classes=new Set();
  return stub({dataset:{},style:stub(),classList:stub({contains:x=>classes.has(x),add:x=>classes.add(x),remove:x=>classes.delete(x)}),
    querySelector:()=>null,querySelectorAll:()=>[],getContext:()=>stub({createLinearGradient:()=>stub(),createRadialGradient:()=>stub()}),
    getBoundingClientRect:()=>({width:200,height:100}), getClientRects:()=>[1],children:[],clientWidth:200,clientHeight:100});
}
const config={
  satranc:['match','commitMove(liveBoard.parseMoveString("e2e4"),false)','liveBoard.toFEN()'],
  go:['match','commitGoMove(0)','Array.from(liveBoard.grid)'],
  quoridor:['game','commitMove(eng.generatePawnMoves(currentLiveState())[0],null)','currentLiveState().pawns'],
  tavla:['game','rollDiceAndBeginTurn(2,1);game.phase="moving";executeHumanSteps([game.legalGen.uniqueSequences[0].steps[0]])','[game.d1,game.d2,game.playedSteps,Array.from(game.workingState.pts)]'],
  bilardo:['match','renderer.scene.balls[0].x=-1.1;updateHudUI()','renderer.scene.balls.map(b=>[b.x,b.z])'],
  curling:['match','match.stonesThrown=2;renderer.scene.stones=[eng.makeStone(7,eng.TEAM_RED,.2,eng.BUTTON_Z,true)];updateScoreboardAndHud()','renderer.scene.stones.map(s=>[s.id,s.x,s.z])']
};
function launch(name,previous,eco=false,root='.') {
  const html=fs.readFileSync(require('node:path').join(root,name+'-3d-grandmaster.html'),'utf8');
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const [game,move,position]=config[name];
  const factory=script.match(/function (create\w+EngineModule)\(/)[1];
  const start=script.indexOf('function '+factory+'('),end=script.indexOf('\nfunction ',start+1);
  const app=script.match(/function (init\w+App)\(CLEAN_INITIAL_HTML\)/)[1];
  let code=script.slice(script.indexOf('function '+app+'('),script.lastIndexOf('  if (document.readyState')).trimEnd();
  if (name === 'curling') {
    code = code.replace('function finishShotReplay() {', 'function finishShotReplay() { window.replayed = eng.cloneStones(renderer.scene.stones);')
      .replace('function onAllStonesSettled() {', 'function onAllStonesSettled() { window.delivered = eng.cloneStones(renderer.scene.stones);');
  }
  const ids=new Map(Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>[m[1],element()]));
  const doc=stub({documentElement:element(),body:element(),hidden:false,createTextNode:x=>x,createElement:element,
    querySelectorAll:()=>[],querySelector:s=>s.includes('.open')?null:element(),getElementById:k=>ids.get(k)});
  const win=stub({matchMedia:()=>stub({matches:false}),devicePixelRatio:1,localStorage:{getItem:k=>
    /(?:opponent|opp|gm_mode)$/.test(k)?'2p':null,setItem:noop},crypto});win.parent=win;
  const scene={board:new Int8Array(64),pieceAnims:[],placeAnims:[],checkerAnims:[],dice:[{},{}],thermalTrail:[],particles:[]};
  const renderer=stub({supported:true,scene,cam:{target:[0,0,0]},sqToWorld:()=>[0,0,0],sqToWorldXZ:()=>[0,0],idxToWorldXZ:()=>[0,0],
    getCheckerSlot3D:()=>({x:0,z:0})});
  let capture, tick;
  renderer.setOnPhysicsStep = renderer.setOnPhysicsTick = handler => {tick=handler;};
  const ctx=vm.createContext({window:win,document:doc,navigator:{},performance,crypto,queueMicrotask:noop,
    setTimeout:noop,clearTimeout:noop,setInterval:noop,clearInterval:noop,requestAnimationFrame:noop,attach3DInputController:noop,
    gmRuntime:{eco,newMatchId:()=>name+'-fixture',movePicker:()=>noop,session:(id,take,restore,fresh)=>{
      capture=take;if(previous)restore(previous);else fresh();return noop;
    }}});
  vm.runInContext('let seed='+Number(process.env.GM_SEED || 3201)+'; Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);',ctx);
  for(const [,fn] of code.matchAll(/= (create\w+(?:Runner|WebGLModule|RendererModule|AudioModule))\(/g)) {
    ctx[fn]=()=>fn.includes('Audio')?stub({muted:false}):fn.includes('Runner')?stub({search:()=>new Promise(noop),solve:()=>new Promise(noop)}):renderer;
  }
  const fire = name === 'bilardo' ? 'match.opponent="2p";fireShot({angle:.35,power:.6,spinX:.15,spinY:0,elevationDeg:4});' :
    name === 'curling' ? 'match.opponent="2p";deliverStone({weight:.45,aimX:.12,curlSign:1});match.sweepButtonHeld=true;' : '';
  const api=vm.runInContext(script.slice(start,end)+'\n'+code.slice(0,-1)+
    '\nreturn {fire(){'+fire+'},act(){'+game+'.opponent="2p";'+(name==='satranc'?'match.mode="2p";':'')+move+'},position(){return '+position+'},'+
    (name === 'curling' ? 'replay:startLastShotReplay,release(){match.sweepButtonHeld=false;},' : '')+
    'inMotion(){'+(name==='bilardo'?'match.ballsMoving=true;':name==='curling'?'match.phase="gliding";':'')+'}};\n}\n'+app+'("")',ctx);
  return {api,capture,tick,win};
}
const plain = value => JSON.parse(JSON.stringify(value,(_,v)=>ArrayBuffer.isView(v)||Object.prototype.toString.call(v)==='[object Set]'?Array.from(v):v));
for(const name of Object.keys(config)) {
  if(process.env.GM_REFERENCE){
    const legacy=launch(name,null,false,process.env.GM_REFERENCE);legacy.api.act();
    const migrated=launch(name,plain(legacy.capture()));
    assert.deepEqual(plain(migrated.api.position()),plain(legacy.api.position()),'v3.2 save '+name);
  }
  const first=launch(name);first.api.act();const saved=plain(first.capture());
  const resumed=launch(name,saved);
  assert.deepEqual(plain(resumed.api.position()),plain(first.api.position()),name);
  if(name==='bilardo'||name==='curling'){first.api.inMotion();assert.equal(first.capture(),null);}
  console.log(name+' app checkpoint and resume passed');
}

for(const name of ['bilardo','curling']){
  let reference;
  for(const eco of [false,true]) for(const hz of [30,60,144,360]){
    const app=launch(name,null,eco);app.api.fire();
    assert.equal(app.capture(),null,name+' in-flight checkpoint');
    let frames=0;
    while(app.tick(1/hz) && frames<hz*90) {
      frames++;
      if(name==='curling' && frames===hz) app.api.release();
    }
    assert(frames>1 && frames<hz*90,name+' live shot at '+hz+' Hz');
    const settled=plain(app.capture());
    const score=name==='bilardo'?settled.table.scores:settled.match.scores;
    const history=name==='bilardo'?settled.table.shotHistory:settled.match.shotHistory;
    assert.equal(history.length,1);
    const outcome={positions:plain(app.api.position()),score,history};
    if (name === 'curling') {
      app.api.replay();
      let replayFrames = 0;
      while (app.tick(1/hz) && ++replayFrames < hz*200) {}
      assert(replayFrames > 1 && replayFrames < hz*200);
      const positions = stones => plain(stones.map(s=>[s.x,s.z,s.inPlay]));
      assert.deepEqual(positions(app.win.replayed), positions(app.win.delivered), 'replay endpoint '+hz);
      assert.deepEqual(plain(app.capture()).match.shotHistory, history);
    }
    if(reference) assert.deepEqual(outcome,reference,name+' render rate '+hz);
    else reference=outcome;
  }
  console.log(name+' live application physics callback at 30, 60, 144 and 360 Hz passed');
}
