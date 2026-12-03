'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const camera = {theta:0.3};
const runtime=fs.readFileSync(path.join(root,'scripts/offline-runtime.js'),'utf8');
const outputFunction=runtime.slice(runtime.indexOf('  function connectAudioOutput'),runtime.indexOf('  function preference'));
const cases = {
  satranc: {ErrorBuzz:[], Pickup:[18,0,camera], Move:[20,1,camera], Capture:[33,2,camera],
    Castle:[6,5,0,camera], Check:[60,1,camera], Promote:[63,2,camera], GameOver:[true], ClockTick:[true]},
  go: {StonePachi:[1,1,true,0,camera], CaptureBowl:[5,true,camera], AtariWarning:[], ErrorBuzz:[], GameEnd:[]},
  tavla: {CupRattle:[camera], DiceLaunch:[1,1,camera], DiceBounce:[1,1,.7,camera],
    CheckerStep:[1,1,true,2,camera], Victory:[true]},
  bilardo: {CueStrike:[0,0,.7,.3,camera], BallCollision:[1,1,4,camera], RailHit:[1,1,2,camera],
    PocketDrop:[1,1,camera], CaromOrVictory:[true]},
  curling: {ReleaseGlide:[0,0,.6,camera], SweepScrub:[0,0,camera,.7], GraniteCollision:[1,1,2,camera], EndScoreFanfare:[]},
  quoridor: {PawnMove:[1,1,true,camera], WallSlotLock:[1,1,camera], IllegalBuzz:[], ClockTick:[], VictoryFanfare:[]},
  index: {Select:[2], LaunchChord:[], TrophyFanfare:[]}
};

function fixtures() {
  return Object.entries(cases).map(([game, effects]) => {
    const file = game === 'index' ? 'index.html' : game + '-3d-grandmaster.html';
    const html = fs.readFileSync(path.join(root,file),'utf8');
    const match = /^function (create\w*Audio\w*)\(/m.exec(html);
    const source = html.slice(match.index, html.indexOf('\nfunction ', match.index+1));
    return {game, effects, source:outputFunction+'\ngmRuntime.connectAudioOutput=connectAudioOutput;\n'+source+'\nreturn '+match[1]+'();'};
  });
}

function graph() {
  const sources = [];
  function automate(value,time) { assert(Number.isFinite(value) && Number.isFinite(time) && time >= 0); }
  function node() {
    const n = {outputs:[],connect(to){assert(to); this.outputs.push(to);},disconnect(){this.outputs=[];}};
    for (const key of ['gain','threshold','knee','ratio','attack','release','frequency','Q','positionX','positionY','positionZ','playbackRate']) {
      n[key] = {value:1,setValueAtTime:automate,linearRampToValueAtTime:automate,
        exponentialRampToValueAtTime(v,t){assert(v>0); automate(v,t);}};
    }
    return n;
  }
  function source() {
    return {...node(),start(t=0){this.begin=t; sources.push(this);},stop(t){this.end=t;}};
  }
  return {sources,destination:node(),sampleRate:48000,currentTime:1,state:'running',
    createBufferSource:source,createOscillator:source,createConvolver:node,createBiquadFilter:node,
    createPanner:node,createGain:node,createWaveShaper:node,createDynamicsCompressor:node,
    close(){this.state='closed';return Promise.resolve();},
    createBuffer(count,length,rate){
      const channels=Array.from({length:count},()=>new Float32Array(length));
      return {duration:length/rate,getChannelData:i=>channels[i]};
    }};
}
function reaches(node,destination) {
  return node===destination || node.outputs.some(out=>reaches(out,destination));
}
function verify({game,effects,source}) {
  let context;
  const events={};
  const doc={hidden:false,addEventListener(k,fn){events[k]=fn;}};
  const win={parent:{},addEventListener(k,fn){events[k]=fn;},AudioContext:function(){return context=graph();}};
  const audio=new Function('window','document','gmRuntime',source)(win,doc,{haptics:()=>false});
  assert.deepEqual(Object.keys(audio).filter(k=>k.startsWith('play')).sort(),Object.keys(effects).map(n=>'play'+n).sort());
  audio.unlock();
  assert.equal(context.sources.length,0);
  for (const [name,args] of Object.entries(effects)) {
    const start=context.sources.length;
    audio['play'+name](...args);
    const emitted=context.sources.slice(start);
    assert(emitted.length,game+'/'+name);
    for(const n of emitted){
      assert(reaches(n,context.destination),game+'/'+name+' disconnected');
      const end=n.end ?? n.begin+n.buffer?.duration/n.playbackRate.value;
      assert(!n.loop && Number.isFinite(end) && end>n.begin && end-context.currentTime<3,game+'/'+name+' duration');
    }
  }
  for(const mode of ['mute','visibility','studio']){
    const old=context;
    const toggle=on=>{
      if(mode==='mute') audio.setMuted(on);
      if(mode==='visibility'){doc.hidden=on;events.visibilitychange();}
      if(mode==='studio') events.message({source:win.parent,data:{type:'gm_visibility',visible:!on}});
    };
    toggle(true);
    assert.equal(old.state,'closed');
    assert(old.sources.every(n=>!reaches(n,old.destination)));
    const count=old.sources.length;
    for(const [name,args] of Object.entries(effects))audio['play'+name](...args);
    assert.equal(context,old);assert.equal(old.sources.length,count);
    toggle(false);audio.unlock();assert.notEqual(context,old);assert.equal(context.sources.length,0);
    const [name,args]=Object.entries(effects)[0];
    audio['play'+name](...args);assert(context.sources.some(n=>reaches(n,context.destination)));
  }
  console.log(game,Object.keys(effects).length,'effects passed');
}
if(require.main===module) fixtures().forEach(verify);
module.exports={fixtures};
