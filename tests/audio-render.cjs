'use strict';
const {fixtures}=require('./audio.cjs');

// Run in a browser so the filters, panners, compressor and reverb process actual PCM.
async function renderEffects(fixtures, onBuffer) {
  const results=[];
  for(const {game,effects,source} of fixtures){
    for(const [name,args] of [...Object.entries(effects), ['Sequence',[]]]){
      for (const voices of (name === 'Sequence' ? [1] : [1,12])) {
        const rate=44100;
        const ctx=new OfflineAudioContext(2,rate*3,rate);
        let offset = 0;
        const timeline = new Proxy(ctx,{get(target,key) {
          if (key === 'currentTime') return offset;
          const value = target[key];
          return typeof value === 'function' ? value.bind(target) : value;
        }});
        const win={AudioContext:function(){return timeline;},addEventListener(){}};
        const doc={hidden:false,addEventListener(){}};
        const audio=new Function('window','document','gmRuntime',source)(win,doc,{haptics:()=>false});
        if (name === 'Sequence') {
          for (const [effect, parameters] of Object.entries(effects)) {
            audio['play'+effect](...parameters);
            offset += .075;
          }
        } else for (let i=0;i<voices;i++) audio['play'+name](...args);
        const pcm=await ctx.startRendering();
        let peak=0,tail=0;
        for(let c=0;c<pcm.numberOfChannels;c++){
          const channel=pcm.getChannelData(c);
          for(let i=0;i<channel.length;i++){
            const a=Math.abs(channel[i]);
            peak=Math.max(peak,a);
            if(i>channel.length-rate/4)tail=Math.max(tail,a);
          }
        }
        if(!(peak>0.0001 && peak<10**(-1/20) && tail<0.0001))throw Error(game+'/'+name+' peak='+peak+' tail='+tail);
        results.push({game,name,voices,peak,tail,dbFS:20*Math.log10(peak)});
        if(onBuffer && voices===1) onBuffer(game,name,pcm);
      }
    }
  }
  return results;
}

if(require.main===module){
  const data=JSON.stringify(fixtures()).replaceAll('<','\\u003c');
  async function preview(data, render) {
    let player, active, group;
    const status=document.querySelector('output');
    const names={satranc:'Satranç',go:'Go',tavla:'Tavla',bilardo:'Bilardo',curling:'Curling',quoridor:'Quoridor',index:'Lobi'};
    const labels={Sequence:'Karışık oyun sesleri',ErrorBuzz:'Geçersiz hamle',Pickup:'Taşı kaldır',Move:'Hamle',Capture:'Taş al',Castle:'Rok',Check:'Şah',Promote:'Terfi',GameOver:'Oyun sonu',ClockTick:'Saat',
      StonePachi:'Taş koy',CaptureBowl:'Kâseye taş bırak',AtariWarning:'Atari',GameEnd:'Oyun sonu',CupRattle:'Zar kabını salla',DiceLaunch:'Zar at',DiceBounce:'Zar sekmesi',CheckerStep:'Pul kır',Victory:'Mars',
      CueStrike:'Istaka vuruşu',BallCollision:'Top teması',RailHit:'Bant',PocketDrop:'Cebe düşüş',CaromOrVictory:'Maç sonu',ReleaseGlide:'Taşı bırak',SweepScrub:'Süpür',GraniteCollision:'Granit teması',EndScoreFanfare:'End puanı',
      PawnMove:'Piyon sıçraması',WallSlotLock:'Duvarı yerleştir',IllegalBuzz:'Geçersiz duvar',VictoryFanfare:'Zafer',Select:'Oyun seç',LaunchChord:'Oyunu aç',TrophyFanfare:'Kupa'};
    try {
      const results=await render(data,(game,name,pcm)=>{
        if(group?.id!==game){
          group=document.createElement('fieldset');group.id=game;
          const title=document.createElement('legend');title.textContent=names[game];group.append(title);
          document.body.append(group);
        }
        const button=document.createElement('button');button.textContent=labels[name];group.append(button);
        button.onclick=async()=>{
          player??=new AudioContext();await player.resume();active?.stop();
          active=player.createBufferSource();active.buffer=pcm;active.connect(player.destination);active.start();
        };
      });
      status.textContent=results.length+' ses ölçümü tamamlandı. Dinlemek için bir efekt seçin.';
    } catch(error){status.textContent=String(error);}
  }
  process.stdout.write('<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Grandmaster ses kontrolü</title><style>body{font:1rem system-ui;max-width:65rem;margin:2rem auto;padding:0 1rem}fieldset{margin:1rem 0;border:1px solid #aaa}button{margin:.25rem;padding:.5rem}</style><h1>Grandmaster ses kontrolü</h1><output>Sesler hazırlanıyor…</output><script>('+preview.toString()+')('+data+',('+renderEffects.toString()+'))</script>');
}
module.exports={renderEffects};
