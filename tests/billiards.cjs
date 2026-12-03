const fs = require('node:fs'), assert = require('node:assert/strict');
const html = fs.readFileSync('bilardo-3d-grandmaster.html','utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new Function(script);
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(ids.length,new Set(ids).size);
for (const [,id] of script.matchAll(/getElementById\('([^']+)'\)/g)) assert.ok(ids.includes(id),id);
assert.ok(!/https?:\/\//i.test(html));
function section(a,b){const i=script.indexOf(a),j=script.indexOf(b,i+1);assert.ok(i>=0&&j>i);return script.slice(i,j)}
const engine = new Function(section('function createBilliardsEngineModule','function createPoolAiRunner')+';return createBilliardsEngineModule()')();
for (const [mode,count] of [['8ball',16],['9ball',10],['3cushion',3]]) {
 const balls=engine.createRack(mode), orig=JSON.stringify(balls);
 assert.equal(balls.length,count);
 const params={angle:0.6,power:.88,spinX:.12,spinY:.25,elevationDeg:4};
 const prev=engine.simulateXRayPreview(balls,0,params,mode,true);
 assert.ok(prev.cuePath.length>1 && prev.cuePath.flat().every(Number.isFinite));
 assert.equal(JSON.stringify(balls),orig);
 if(mode==='3cushion') assert.ok(prev.diamondSummary.rcFormula);
 assert.ok(engine.applyCueStrike(balls,0,params));
 const tracker=engine.createShotTracker(0);let steps=0;
 while(engine.stepPhysicsSubstep(balls,1/240,mode,tracker,false) && steps++<18000){}
 assert.ok(steps>0 && steps<18000); assert.ok(balls.every(b=>Number.isFinite(b.x)&&Number.isFinite(b.z)));
}
console.log('Standalone JS, unique/referenced IDs, three rack types, X-Ray, RC and shot physics passed.');
const fov = new Function('aspect','return '+script.match(/const fovy = ([^;]+);/)[1]);
for(const aspect of [.35,.55,.8,1,1.3,1.65,2,2.6,3.3]){
 for(const [r,phi] of [[12.6,.02],[12.8,.72]]) for(const x of [-4.8,4.8]) for(const z of [-2.6,2.6]){
  const depth=r-z*Math.sin(phi), tangent=Math.tan(fov(aspect)/2);
  assert.ok(Math.abs((x-.22)/(depth*tangent*aspect))<1 && Math.abs(z*Math.cos(phi)/(depth*tangent))<1);
 }
}
console.log('Both overview cameras contain all four rail corners at nine canvas aspect ratios.');
const events = new Map(),style={setProperty(){}}, el={powerTrack:{addEventListener:(k,v)=>events.set(k,v),setPointerCapture(){},getBoundingClientRect:()=>({height:100})},powerFill:{style},powerHandle:{style},powerPctLbl:{}};
const renderer={scene:{},requestRender(){}}, shots=[];
new Function('el','renderer','audio','isHumanTurn','refreshAimForesight','fireShot', section('  let pullPointer','  // ===================== CAMERA,'))(el,renderer,{unlock(){}},()=>true,()=>{},s=>shots.push(s));
function drag(type,y,id=1){events.get(type)({pointerId:id,clientY:y,button:0})}
drag('pointerdown',5);drag('pointerup',5);assert.equal(shots.length,0);
drag('pointerdown',5);drag('pointermove',75);drag('pointercancel',75);drag('pointerup',75);assert.equal(shots.length,0);
drag('pointerdown',5);drag('pointermove',46);drag('pointerup',75,2);assert.equal(shots.length,0);drag('pointerup',46);assert.equal(shots.length,1);assert.equal(shots[0].power,.5);
const listeners={},clicks=[];let focusModal=null,human=true,pullPointer=null;
const document={querySelector:()=>focusModal,getElementById:id=>({click:()=>clicks.push(id)})};
const scene={aimAngle:0,spinX:.2,spinY:0,elevationDeg:4};let shot;
new Function('window','document','renderer','match','isHumanTurn','pullPointer','refreshAimForesight','audio','fireShot','closeModal',section('  const shortcutButtons','  function syncOptGroup'))({addEventListener:(k,f)=>listeners[k]=f},document,{scene},{aimPowerRef:.8},()=>human,pullPointer,()=>{},{unlock(){}},s=>shot=s,()=>focusModal=null);
const key=(k,target={},repeat=false)=>listeners.keydown({key:k,target,repeat,preventDefault(){}});
key('ArrowRight');assert.ok(scene.aimAngle>0);key('ArrowLeft');assert.equal(scene.aimAngle,0);key(' ');assert.equal(shot.power,.8);
shot=null;human=false;key(' ');assert.equal(shot,null);human=true;key(' ',{closest:()=>true});assert.equal(shot,null);key(' ',{},true);assert.equal(shot,null);
key('2');assert.deepEqual(clicks,['camSalon']);focusModal={};key('x');key('Escape');assert.equal(focusModal,null);assert.equal(clicks.length,1);
console.log('Power tap, cancelled pull, secondary finger, half-power shot, keyboard aim, fire and modal guards passed.');

// Reference shot coordinates in the engine's 8.8-unit table. Contact tolerance is
// one ten-thousandth of table length. Only the shared simulated horizon is compared.
const tolerance = 1e-4;
const referenceShots = [
  {name:'straight',balls:[[0,-1,0],[1,0,0]],angle:0},
  {name:'cut',balls:[[0,-1,0],[1,0,.1]],angle:0},
  {name:'rail',balls:[[0,2,1.9]],angle:Math.PI/2},
  {name:'spin',balls:[[0,-1,0],[1,.3,.12]],angle:0,spinX:.8,elevationDeg:22},
  {name:'three cushions',mode:'3cushion',balls:[[0,0,0],[1,.899188,.477034],[3,-3.934352,-.305286]],
    angle:.3,power:1,spinY:.3,elevationDeg:0},
  {name:'pocket mouth',balls:[[0,0,-1.65]],angle:-Math.PI/2}
];
for(const fixture of referenceShots) {
  const params=Object.assign({power:.5,spinX:0,spinY:0,elevationDeg:4},fixture);
  const mode=fixture.mode || '9ball';
  const initial=fixture.balls.map(args=>engine.makeBall(...args));
  const prediction=engine.simulateXRayPreview(initial,0,params,mode,true);
  function simulate(hz) {
    const balls=engine.cloneBalls(initial),tracker=engine.createShotTracker(0);
    engine.applyCueStrike(balls,0,params);
    let acc=0,contact=null;
    for(let f=0;f<100*hz;f++){
      acc+=1/hz;
      while(acc>=1/240){
        acc-=1/240;
        const moving=engine.stepPhysicsSubstep(balls,1/240,mode,tracker,true);
        if(tracker.firstHitId>=0 && !contact)contact=[balls[0].x,balls[0].z];
        if(!moving)return {contact,first:tracker.firstHitId,rails:tracker.railContacts,pocketed:tracker.pocketed.map(p=>p.id),
          rule:engine.adjudicateShot({mode,turn:0,scores:[0,0]},tracker,balls)};
      }
    }
    assert.fail('Shot did not settle: '+fixture.name);
  }
  const reference=simulate(30);
  for(const hz of [60,144,360])assert.deepEqual(simulate(hz),reference,fixture.name);
  assert.equal(prediction.firstHitId,reference.first);
  if(fixture.name==='rail'){
    assert(reference.rails>0);
    const rail=prediction.railBounces[0];
    assert(Math.abs(rail.z-(engine.HALF_W-engine.BALL_R))<1e-6);
    assert(Math.abs(rail.exitAngle+90)<.1);
  }
  if(fixture.mode==='3cushion'){assert(prediction.caromScored);assert(reference.rule.scored);}
  if(fixture.name==='pocket mouth')assert(reference.pocketed.includes(0));
  if(reference.contact) {
    const error=Math.hypot(prediction.ghostPos[0]-reference.contact[0],prediction.ghostPos[1]-reference.contact[1])/(2*engine.HALF_L);
    assert(error<tolerance,fixture.name);console.log(fixture.name+' first-contact error / table length = '+error);
  }
}
for(const rails of [2,3,4]){
  const t=engine.createShotTracker(0);t.secondObjHit=true;t.railsAtCaromCompletion=rails;
  const result=engine.adjudicateShot({mode:'3cushion',turn:0,scores:[0,0]},t,[]);
  assert.equal(result.scored,rails>=3);
}

// Ray against a circle of radius 2R for a stationary equal-radius object ball.
// Allow one fixed-step displacement at this power and 3 degrees of cut/throw.
for(const offset of [0,.1,-.1]){
  const balls=[engine.makeBall(0,-1,0),engine.makeBall(1,0,offset)];
  const shot={angle:0,power:.5,spinX:0,spinY:0,elevationDeg:0};
  const geomX=-Math.sqrt((2*engine.BALL_R)**2-offset**2);
  const geomAngle=Math.atan2(offset,-geomX)*180/Math.PI;
  const preview=engine.simulateXRayPreview(balls,0,shot,'9ball',true);
  const error=Math.hypot(geomX-preview.ghostPos[0],preview.ghostPos[1]);
  const angleError=Math.abs(geomAngle-preview.objectExitAngle);
  assert(error<.027 && angleError<3,JSON.stringify({offset,error,angleError}));
  console.log('Geometric contact error (table units), object angle error (degrees):',offset,error,angleError);
}

// Exercise the production audio entry points, including a stretch of free travel.
{
  const sources=[];
  const param=()=>({value:0,setValueAtTime(){}});
  const node=()=>({connect(){},disconnect(){}});
  const context={
    sampleRate:48000,currentTime:0,state:'running',
    createDynamicsCompressor:()=>Object.assign(node(),Object.fromEntries(
      ['threshold','knee','ratio','attack','release'].map(k=>[k,param()]))),
    createWaveShaper:node,createConvolver:node,createGain:()=>({...node(),gain:param()}),createPanner:node,
    createBuffer(channels,length){
      const pcm=Array.from({length:channels},()=>new Float32Array(length));
      return {getChannelData:c=>pcm[c],duration:length/this.sampleRate};
    },
    createBufferSource(){
      return {...node(),playbackRate:param(),start(time){sources.push({source:this,time});}};
    }
  };
  const mockWindow={AudioContext:function(){return context;},addEventListener(){}};
  const audio=new Function('window','document','gmRuntime',
    require('./audio.cjs').fixtures().find(row=>row.game==='bilardo').source
  )(mockWindow,{hidden:false,addEventListener(){}},{haptics:()=>false});
  assert.equal(audio.unlock(),context);assert.equal(sources.length,0,'Unlock must be silent');
  audio.playCueStrike(0,0,.65,0,null);
  context.currentTime=.6;audio.playBallCollision(0,0,4,null);
  context.currentTime=1.2;audio.playRailHit(0,0,2,null);
  context.currentTime=1.8;audio.playPocketDrop(0,0,null);
  assert.equal(sources.length,5);
  for(const {source} of sources){
    assert(!source.loop && source.buffer.duration/source.playbackRate.value<.12,'Lingering contact sound');
    const pcm=source.buffer.getChannelData(0);
    assert(pcm.some(v=>Math.abs(v)>.15) && pcm.every(v=>Math.abs(v)<1));
    assert(pcm.slice(-100).every(v=>Math.abs(v)<.002),'Impact tail did not decay');
  }
  audio.setMuted(true);audio.playBallCollision(0,0,4,null);assert.equal(sources.length,5);
  console.log('Silent unlock, four distinct contact buffers, short decays, no looping sources and mute passed.');
}

// A restored or edited layout can place two centers at exactly the same point.
{
  const balls=[engine.makeBall(0,0,0),engine.makeBall(1,0,0)];
  engine.stepPhysicsSubstep(balls,1/240,'9ball',engine.createShotTracker(0),false);
  assert(Math.hypot(balls[0].x-balls[1].x,balls[0].z-balls[1].z)>=2*engine.BALL_R,'Coincident balls still overlap');
}

// Translational plus rotational energy per unit mass of a uniform solid sphere.
for (const spin of [-.65,0,.65]) {
  const balls=[engine.makeBall(0,-1,0),engine.makeBall(1,0,.07)];
  engine.applyCueStrike(balls,0,{angle:0,power:.64,spinX:spin,spinY:0,elevationDeg:0});
  const energy=()=>balls.filter(b=>b.active).reduce((sum,b)=>sum+(b.vx**2+b.vz**2)/2+
    engine.BALL_R**2*(b.wx**2+b.wy**2+b.wz**2)/5,0);
  let previous=energy(),ticks=0;
  while(engine.stepPhysicsSubstep(balls,1/240,'3cushion',null,true)){
    const next=energy();
    assert(next<=previous+1e-7,'Unpowered energy increase at '+ticks+': '+previous+' -> '+next);
    previous=next;
    assert(++ticks<20000,'Low speed stop');
  }
}
