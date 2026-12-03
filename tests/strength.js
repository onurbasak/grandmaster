'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const baseSeed=Number(process.env.GM_SEED||3201);
function engine(root,game) {
  const html=fs.readFileSync(path.join(root,game+'-3d-grandmaster.html'),'utf8');
  const match=/function (create\w+EngineModule)\(/.exec(html);
  const end=html.indexOf('\nfunction ',match.index+1);
  return new Function(html.slice(match.index,end)+'\nreturn '+match[1]+'()')();
}
// Each solver receives the same time/depth or candidate-count budget in both builds.
const fixtures={
  satranc(e,i,think){
    const p=e.CHESS_ACADEMY[i];
    const r=think(()=>e.createSearcher().searchSync({startFen:p.fen,uciHistory:[],maxDepth:5,timeMs:180,allowBook:false,allowNoise:false}));
    const b=e.createBoard();b.loadFEN(p.fen);
    for(const u of r.pvUci)assert(b.makeMove(b.parseMoveString(u)),u);
    return [p.id,r.bestUci,p.line[0]===r.bestUci];
  },
  go(e,i,think){
    const p=e.GO_ACADEMY[i],toIdx=c=>e.coordToIdx(c,p.size);
    const r=think(()=>e.searchGoMctsSync({level:2,size:p.size,initBlack:p.black.map(toIdx),initWhite:p.white.map(toIdx),initSide:e.BLACK}));
    const move=e.idxToCoord(r.bestIdx,p.size);
    return [p.id,move,p.solutions.includes(move)];
  },
  tavla(e,i,think){
    const p=e.BG_ACADEMY[i],state=e.createCustomState(p.spec);
    const r=think(()=>e.solveBestTurnSync({state,level:2,side:e.WHITE,d1:p.d1,d2:p.d2,allowNoise:false}));
    const s=r.bestSeq.endState;
    return [p.id,e.formatSequenceNotation(r.bestSeq.steps,e.WHITE),
      i===0?s.pts[5]>=2:i===1?s.pts[4]>=2 && s.barB>0:[4,5,6,7,8,9].every(n=>s.pts[n]>=2)];
  },
  quoridor(e,i,think){
    const p=e.QUORIDOR_ACADEMY[i],before=p.setup(),r=think(()=>e.searchBestMoveSync(before,2,180));
    const after=e.applyMove(before,r.move);
    return [p.id,e.moveToNotation(r.move),p.check(before,after,r.move,e.computeTelemetry(before),e.computeTelemetry(after)).ok];
  },
  bilardo(e,i,think){
    const p=e.POOL_ACADEMY[i],balls=p.balls.map(args=>e.makeBall(...args));
    const shot=think(()=>e.solveBestShotSync({balls,cueBallId:0,gameMode:p.discipline,myGroup:p.groups[0],level:2,allowNoise:false}));
    const tracker=e.createShotTracker(0);
    e.applyCueStrike(balls,0,shot);
    let n=0;while(e.stepPhysicsSubstep(balls,1/240,p.discipline,tracker,true))assert(++n<24000);
    const verdict=e.adjudicateShot({mode:p.discipline,turn:0,groups:p.groups,scores:[0,0]},tracker,balls);
    return [p.id,[shot.angle,shot.power],p.checkSuccess(tracker,balls,verdict)];
  },
  curling(e,i,think){
    const p=e.CURLING_ACADEMY[i],before=p.setup(),stones=e.cloneStones(before);
    const shot=think(()=>e.solveBestCurlingShotSync({stones,team:e.TEAM_RED,level:2,fgzLimit:p.fgzLimit,allowNoise:false}));
    const stone=e.makeStone(888,e.TEAM_RED,0,e.RELEASE_Z,false);
    e.launchStone(stone,shot);stones.push(stone);
    let n=0;while(e.stepCurlingSubstep(stones,1/200,.35,888,null))assert(++n<20000);
    const adj=e.adjudicateSettledShot(before,stones,888,0,p.fgzLimit);
    return [p.id,[shot.aimX,shot.weight],p.check(adj.finalStones,e.computeHouseScore(adj.finalStones),adj).ok];
  }
};
const report={seed:baseSeed,versions:{}};
for(const [version,root] of [[process.env.GM_REFERENCE_LABEL || '3.2',process.env.GM_REFERENCE],['candidate',process.cwd()]]){
  const games=report.versions[version]={};
  for(const [game,fixture] of Object.entries(fixtures)){
    let seed=baseSeed;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const e=engine(root,game), results=[];
    for(let i=0;i<3;i++){
      let ms;
      const [id,move,solved]=fixture(e,i,fn=>{const t=performance.now(),r=fn();ms=performance.now()-t;return r;});
      results.push({id,move,solved:Boolean(solved),ms});
    }
    games[game]={solved:results.filter(r=>r.solved).length,total:results.length,maxResponseMs:Math.max(...results.map(r=>r.ms)),results};
    console.log(version,game,games[game].solved+'/'+results.length);
  }
}
fs.writeFileSync(path.join(process.env.REPORT_DIR,'strength.json'),JSON.stringify(report,null,2)+'\n');
