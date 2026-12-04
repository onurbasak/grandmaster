'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
let seed = Number(process.env.GM_SEED || 3201);
Math.random = () => ((seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 4294967296);
const choose = choices => choices[Math.floor(Math.random()*choices.length)];
function engine(game) {
  const html = fs.readFileSync(game+'-3d-grandmaster.html','utf8');
  const match = /function (create\w+EngineModule)\(/.exec(html);
  return new Function(html.slice(match.index,html.indexOf('\nfunction ',match.index+1))+'\nreturn '+match[1]+'()')();
}
function chess() {
  const e=engine('satranc'), b=e.createBoard();
  b.loadFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  for(let ply=0;ply<1000;ply++) {
    const status=b.getGameStatus();
    if(status.over) return status.type+' · '+ply;
    assert(b.makeMove(choose(b.genLegalMoves())));
  }
  assert.fail('Chess did not terminate');
}
function go() {
  const e=engine('go'), b=e.createGoBoard(9,6.5);
  for(let ply=0;ply<200;ply++) {
    const moves=[];
    for(let sq=0;sq<81;sq++) if(!b.grid[sq] && !b.isTrueEye(sq,b.side) && b.inspectMove(sq,b.side).legal) moves.push(sq);
    assert(b.playMove(moves.length && ply<160 ? choose(moves) : e.PASS_MOVE).ok);
    if(b.consecutivePasses===2) {
      const score=b.analyzeInfluenceAndScore(null);
      assert(Number.isFinite(score.liveLeadBlack));
      return 'two passes · '+ply;
    }
  }
  assert.fail('Go did not terminate');
}
function backgammon() {
  const e=engine('tavla');
  let state=e.createInitialState(), side=e.WHITE;
  for(let turn=0;turn<2000;turn++,side=-side) {
    const die=()=>1+Math.floor(6*Math.random());
    const moves=e.generateLegalTurnSequences(state,side,die(),die()).uniqueSequences;
    if(moves.length) state=choose(moves).endState;
    for(const color of [1,-1]) {
      const off=color===1?state.offW:state.offB, bar=color===1?state.barW:state.barB;
      assert.equal(state.pts.reduce((n,v)=>n+Math.max(0,color*v),off+bar),15);
      if(off===15) return 'bear-off · '+turn;
    }
  }
  assert.fail('Backgammon did not terminate');
}
function quoridor(players) {
  const e=engine('quoridor');
  let s=e.createInitialState(players);
  for(let ply=0;ply<240;ply++) {
    const move=e.searchBestMoveSync(s,2,45).move;
    if(move.type==='wall') assert(e.checkWallPlacement(s,move.wr,move.wc,move.ori,s.turn).legal);
    else assert(e.generatePawnMoves(s,s.turn).some(m=>m.to===move.to));
    s=e.applyMove(s,move);
    if(e.getWinner(s)>=0) return 'goal · '+ply;
  }
  assert.fail('Quoridor did not terminate');
}
function pool() {
  const e=engine('bilardo'), balls=e.createRack('9ball'), scores=[0,0];
  let turn=0;
  function spot(id) {
    const ball=balls.find(b=>b.id===id);
    for(let i=0;i<1000;i++) {
      const x=(Math.random()-.5)*7,z=(Math.random()-.5)*3;
      if(balls.every(b=>b===ball || !b.active || Math.hypot(x-b.x,z-b.z)>2*e.BALL_R)) {
        Object.assign(ball,e.makeBall(id,x,z,false)); return;
      }
    }
    assert.fail('No legal placement');
  }
  for(let shot=0;shot<180;shot++) {
    const params=e.solveBestShotSync({balls,cueBallId:0,gameMode:'9ball',level:2,allowNoise:false});
    const tr=e.createShotTracker(0);
    assert(e.applyCueStrike(balls,0,params));
    let steps=0;
    while(e.stepPhysicsSubstep(balls,1/240,'9ball',tr,true)) assert(++steps<24000);
    const result=e.adjudicateShot({mode:'9ball',turn,scores},tr,balls);
    if(result.gameOver) {assert(!result.foul);return 'nine ball · '+(shot+1);}
    scores[turn]+=result.pointsAdded;
    if(result.respawnNine) spot(9);
    if(result.ballInHand) spot(0);
    if(!result.keepTurn) turn=1-turn;
  }
  assert.fail('Nine ball did not terminate');
}
function curling() {
  const e=engine('curling'), totals=[0,0];
  let hammer=e.TEAM_GOLD;
  for(let end=1;end<=16;end++) {
    let stones=[];
    for(let i=0;i<8;i++) {
      const team=i%2?hammer:1-hammer;
      const shot=e.solveBestCurlingShotSync({stones,team,stonesThrownIndex:i,totalStonesInEnd:8,hasHammer:team===hammer,level:1,fgzLimit:5});
      const before=e.cloneStones(stones), stone=e.makeStone(i,team,0,e.RELEASE_Z,false);
      e.launchStone(stone,shot); stones.push(stone);
      let ticks=0;
      while(e.stepCurlingSubstep(stones,1/200,.35,i,null)) assert(++ticks<12000);
      stones=e.adjudicateSettledShot(before,stones,i,i,5).finalStones;
    }
    const score=e.computeHouseScore(stones);
    if(score.points) {totals[score.scoringTeam]+=score.points;hammer=1-score.scoringTeam;}
    if(end>=4 && totals[0]!==totals[1]) return totals.join('–')+' · '+end+' ends';
  }
  assert.fail('Curling did not terminate');
}
for(const play of [chess,go,backgammon,()=>quoridor(2),()=>quoridor(4),pool,curling]) console.log(play.name,play());
