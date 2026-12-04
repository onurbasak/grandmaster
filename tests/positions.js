'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const premium = process.argv.includes('--premium');
const fixturePath = require.resolve(premium ? './fixtures/premium/positions.json' : './fixtures/positions.json');
const positions = require(fixturePath);

function engine(root, game, clock = performance) {
  const html = fs.readFileSync(path.join(root, game + '-3d-grandmaster.html'), 'utf8');
  const factory = /function (create\w+EngineModule)\(/.exec(html);
  const body = html.slice(factory.index, html.indexOf('\nfunction ', factory.index + 1));
  return new Function('performance', body + '\nreturn ' + factory[1] + '()')(clock);
}

const probes = {
  satranc(e, p, think) {
    if (p.budgetProbe) {
      const result = think(() => e.createSearcher().searchSync({startFen:p.fen, maxDepth:4,timeMs:1,allowNoise:false}));
      const board = e.createBoard();
      board.loadFEN(p.fen);
      return [result.bestUci, !!board.parseMoveString(result.bestUci) && result.depth === 0];
    }
    const result = think(() => e.createSearcher().searchSync({startFen:p.fen, uciHistory:[], maxDepth:4, timeMs:180, allowBook:false, allowNoise:false}));
    const board = e.createBoard();
    board.loadFEN(p.fen);
    for (const uci of result.pvUci) assert(board.makeMove(board.parseMoveString(uci)), uci);
    board.loadFEN(p.fen);
    assert(board.makeMove(board.parseMoveString(result.bestUci)));
    if (p.accepted) return [result.bestUci, p.accepted.includes(result.bestUci)];
    return [result.bestUci, board.inCheck() && board.genLegalMoves().length === 0];
  },
  go(e, p, think) {
    const result = think(() => e.searchGoMctsSync({level:2, size:p.size, initBlack:p.black, initWhite:p.white, initSide:e.BLACK}));
    return [result.bestIdx, result.bestIdx === p.goal];
  },
  tavla(e, p, think) {
    const state = e.createCustomState(p);
    if (p.decision) {
      const match = {matchTarget: 9, matchScores: p.away.map(n => 9 - n), cubeValue: p.cube};
      const decision = think(() => e.evaluateDoublingDecision(state, p.side, undefined, match));
      const move = p.decision === 'take' ? (decision.opponentShouldTake ? 'take' : 'drop') : (decision.shouldDouble ? 'double' : 'hold');
      return [move, move === p.decision];
    }
    const result = think(() => e.solveBestTurnSync({state,level:2,side:e.WHITE,d1:p.dice[0],d2:p.dice[1],allowNoise:false}));
    return [e.formatSequenceNotation(result.bestSeq.steps,e.WHITE), result.bestSeq.endState.offW === p.target];
  },
  quoridor(e, p, think) {
    const state = e.createInitialState(p.pawns.length);
    state.pawns = p.pawns.slice();
    state.wallsLeft.fill(p.walls);
    const result = think(() => e.searchBestMoveSync(state, 2, 180));
    if (p.accepted) return [e.moveToNotation(result.move), p.accepted.includes(e.moveToNotation(result.move))];
    return [e.moveToNotation(result.move), Math.floor(e.applyMove(state,result.move).pawns[0]/9) === p.targetRow];
  },
  bilardo(e, p, think) {
    const balls = p.balls.map(b => e.makeBall(...b,false));
    const shot = think(() => e.solveBestShotSync({balls,cueBallId:0,gameMode:'8ball',myGroup:'solid',level:2,allowNoise:false}));
    const tracker = e.createShotTracker(0);
    e.applyCueStrike(balls,0,shot);
    let ticks=0;
    while(e.stepPhysicsSubstep(balls,1/240,'8ball',tracker,true)) assert(++ticks<24000);
    const result=e.adjudicateShot({mode:'8ball',turn:0,groups:['solid','stripe'],scores:[0,0]},tracker,balls);
    return [shot,!result.foul && tracker.pocketed.some(ball=>ball.id===p.target)];
  },
  curling(e, p, think) {
    const before=p.stones.map(([x,z],i)=>e.makeStone(i,e.TEAM_GOLD,x,z,true));
    const shot=think(()=>e.solveBestCurlingShotSync({stones:before,team:e.TEAM_RED,level:2,fgzLimit:0,allowNoise:false}));
    const stones=e.cloneStones(before), stone=e.makeStone(888,e.TEAM_RED,0,e.RELEASE_Z,false);
    e.launchStone(stone,shot);
    stones.push(stone);
    let ticks=0;
    while(e.stepCurlingSubstep(stones,1/200,.35,888,null)) assert(++ticks<20000);
    const result=e.adjudicateSettledShot(before,stones,888,0,0);
    const scored=e.computeHouseScore(result.finalStones).scoringTeam===e.TEAM_RED;
    const removed=!result.finalStones.some(s=>s.team===e.TEAM_GOLD && s.inPlay && s.active && Math.hypot(s.x,s.z-e.BUTTON_Z)<1.83);
    return [shot,scored && (p.target!=='remove-and-score' || removed)];
  }
};
const report={fixtureHash:crypto.createHash('sha256').update(fs.readFileSync(fixturePath)).digest('hex'),games:{}};
if (premium) {
  const frozen = fs.readFileSync(path.join(__dirname,'fixtures/premium/SHA256SUMS'),'utf8').split(/\s+/)[0];
  assert.equal(report.fixtureHash, frozen, 'Premium fixture digest');
}
for(const [game, rows] of Object.entries(positions)){
  const versions={};
  for(const [version,root] of Object.entries({reference:process.env.GM_REFERENCE,candidate:process.cwd()})){
    const e=engine(root,game);
    versions[version]=rows.map((p,i)=>{
      let seed=3201+i,ms;
      Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      let clock = 0;
      const subject = p.budgetProbe ? engine(root, game, {now:()=>++clock * 10}) : e;
      const [move,ok]=probes[game](subject,p,fn=>{
        const start=performance.now(), result=fn();
        ms=performance.now()-start;
        return result;
      });
      return {id:p.id,split:p.split,move,ok,ms};
    });
  }
  const score=rows=>rows.filter(p=>p.split==='acceptance' && p.ok).length;
  const before=score(versions.reference), after=score(versions.candidate);
  const pass=premium ? after>=before && versions.candidate.some((p,i)=>p.split==='acceptance' && p.ok && !versions.reference[i].ok) : after === rows.filter(p => p.split === 'acceptance').length;
  report.games[game]={before,after,pass,...versions};
  console.log(game,before,'→',after,' / '+rows.filter(p=>p.split==='acceptance').length,pass?'PASS':'FAIL');
  if(!pass)process.exitCode=1;
}
fs.writeFileSync(path.join(process.env.REPORT_DIR,premium ? 'premium.json' : 'positions.json'),JSON.stringify(report,null,2)+'\n');
