'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
function engine(file, factory) {
  const source = fs.readFileSync(file + '-3d-grandmaster.html', 'utf8');
  const start = source.indexOf('function ' + factory + '(');
  const end = source.indexOf('\nfunction ', start + 1);
  assert(start >= 0 && end > start);
  return new Function(source.slice(start, end) + '\nreturn ' + factory + '()')();
}
function chess() {
  const e = engine('satranc','createChessEngineModule'), b = e.createBoard();
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  function perft(depth) {
    if (depth === 0) return 1;
    let count = 0;
    for (const m of b.genLegalMoves()) {
      assert(b.makeMove(m));
      count += perft(depth - 1);
      b.unmakeMove();
    }
    return count;
  }
  // Standard opening and Kiwipete legal move trees.
  for (const [fen, counts] of [[start,[20,400,8902,197281]],['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',[48,2039,97862]]]) {
    assert(b.loadFEN(fen));
    counts.forEach((n,i) => assert.equal(perft(i+1),n,fen));
    assert.equal(b.toFEN(),fen);
  }
  for (const row of ['5KR1','6KR','4KR2','3RK3','2KR4']) {
    const side = row === '3RK3' ? 'Q' : 'K';
    assert(b.loadFEN('4k3/8/8/8/8/8/8/' + row + ' w ' + side + ' - 0 1'));
    const fen = b.toFEN(), castle = b.genLegalMoves().find(m => e.mFlags(m) === (side === 'K' ? e.FL_KS : e.FL_QS));
    assert(castle,fen);
    b.makeMove(castle);
    assert.equal(b.board[side === 'K' ? 6 : 2],e.KING);
    assert.equal(b.board[side === 'K' ? 5 : 3],e.ROOK);
    b.unmakeMove();
    assert.equal(b.toFEN(),fen);
  }
  b.loadFEN('k7/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  assert(b.makeMove(b.parseMoveString('e5d6'))); assert.equal(b.board[e.algToSq('d5')],0);
  b.loadFEN('7k/P7/8/8/8/8/8/4K3 w - - 0 1');
  assert.equal(b.genLegalMoves().filter(m => e.mPromo(m)).length,4);
  b.loadFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'); assert.equal(b.getGameStatus().type,'stalemate');
  b.loadFEN(start);
  for (let round = 0; round < 2; round++) for (const u of ['g1f3','g8f6','f3g1','f6g8']) assert(b.makeMove(b.parseMoveString(u)));
  assert.equal(b.getGameStatus().type,'repetition');
  const search = e.createSearcher().searchSync({startFen:start,uciHistory:[],maxDepth:3,timeMs:300,allowNoise:false,allowBook:false});
  const candidates=e.compareCandidates(start,search.bestMove);
  assert.equal(candidates.length,2);assert.notEqual(candidates[0].move,candidates[1].move);
  for (const line of candidates) {
    b.loadFEN(start);
    for(const uci of line.pv){const m=b.parseMoveString(uci);assert(m);assert(b.makeMove(m));}
  }
  b.loadFEN(start); assert(search.pvUci.length);
  for (const u of search.pvUci) { const m = b.parseMoveString(u); assert(m,u); assert(b.makeMove(m)); }
}
function go() {
  const e = engine('go','createGoEngineModule');
  for (const n of [9,13,19]) {
    const b = e.createGoBoard(n,0.5);
    const p = (x,y) => y*n+x;
    const black = [p(1,2),p(3,2),p(2,1)], white = [p(2,2),p(1,3),p(3,3),p(2,4)];
    b.setupInitialStones(black,white,e.BLACK);
    assert.deepEqual(b.playMove(p(2,3)).captured,[p(2,2)]);
    assert.equal(b.inspectMove(p(2,2)).reason,'ko');
    b.playMove(e.PASS_MOVE); assert(b.playMove(e.PASS_MOVE).gameOver);
    assert.equal(b.inspectMove(p(2,2)).reason,'superko');
    b.setupInitialStones([], [1,n], e.BLACK); assert.equal(b.inspectMove(0).reason,'suicide');
    const setup = e.getHandicapIndices(n,2);
    const game = e.createGoBoard(n,-0.5); game.setupInitialStones(setup,[],e.WHITE);
    const moves = [{side:e.WHITE,idx:0},{side:e.BLACK,idx:1},{side:e.WHITE,idx:e.PASS_MOVE}];
    const sgf = e.exportSGF(n,-0.5,moves,setup,[],e.WHITE), parsed = e.importSGF(sgf);
    assert.equal(parsed.komi,-0.5); assert.equal(parsed.initSide,e.WHITE);
    const restored = e.createGoBoard(parsed.size,parsed.komi);
    restored.setupInitialStones(parsed.initBlack,parsed.initWhite,parsed.initSide);
    for (const rec of moves) assert(game.playMove(rec.idx).ok);
    for (const idx of parsed.moves) assert(restored.playMove(idx).ok);
    assert.deepEqual(restored.grid,game.grid); assert.equal(restored.side,game.side);
    assert.deepEqual(parsed.moves,moves.map(m=>m.idx));
    const dead = new Set([0]); assert(Number.isFinite(game.analyzeInfluenceAndScore(dead).exactDiffBlack));
  }
}
function backgammon() {
  const e = engine('tavla','createBackgammonEngineModule');
  const board = e.createCustomState({barW:1,pts:{6:14,1:-15}});
  const turns = e.generateLegalTurnSequences(board,e.WHITE,1,2);
  assert(turns.allValidSequences.every(seq=>seq.steps[0].from === e.BAR_W));
  const last = e.createCustomState({offW:14,pts:{1:1,24:-15}});
  const out = e.generateLegalTurnSequences(last,e.WHITE,1,6);
  assert.equal(out.maxDiceUsable,1); assert(out.allValidSequences.every(seq=>seq.steps[0].die === 6 && seq.steps[0].to === e.OFF_W));
}
function quoridor() {
  const e = engine('quoridor','createQuoridorEngineModule');
  // Independent graph built solely from placed wall geometry (no engine edge masks).
  function distance(st, player) {
    const queue = [[st.pawns[player],0]], seen = new Set();
    for (let i=0;i<queue.length;i++) {
      const [sq,d] = queue[i], x = sq%9, y = Math.floor(sq/9);
      if ([y===0,y===8,x===8,x===0][player]) return d;
      for (const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        const nx=x+dx, ny=y+dy, next=ny*9+nx;
        if (Math.min(nx,ny)<0 || Math.max(nx,ny)>8 || seen.has(next)) continue;
        if (st.placedWalls.some(w=>dy ? w.ori===e.ORI_H && w.wr===Math.min(y,ny) && (x===w.wc || x===w.wc+1) :
          w.ori===e.ORI_V && w.wc===Math.min(x,nx) && (y===w.wr || y===w.wr+1))) continue;
        seen.add(next);queue.push([next,d+1]);
      }
    }
    return Infinity;
  }
  let seed=Number(process.env.GM_SEED || 3201);
  const random = n => {seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n);};
  for (const np of [2,4]) {
    let st=e.createInitialState(np);
    for(let i=0;i<90;i++) {
      const wr=random(8),wc=random(8),ori=random(2);
      const check=e.checkWallPlacement(st,wr,wc,ori,st.turn);
      if (!check.legal) continue;
      const before=JSON.stringify(st),next=e.applyMove(st,{type:'wall',wr,wc,ori});
      for(let p=0;p<np;p++) assert.equal(e.bfsPlayerDistance(next.blocked,next.pawns[p],p),distance(next,p),JSON.stringify(next.placedWalls));
      assert.deepEqual(check.pathDeltas,Array.from({length:np},(_,p)=>distance(next,p)-distance(st,p)));
      assert.equal(check.selfDelta,distance(next,st.turn)-distance(st,st.turn));
      assert.equal(e.checkWallPlacement(next,wr,wc,1-ori,next.turn).legal,false);
      assert.equal(JSON.stringify(st),before); st=next;
    }
  }
  let st=e.createInitialState(2);st.pawns=[40,31];
  assert(e.generatePawnMoves(st,0).some(m=>m.to===22 && m.isJump));
  st=e.applyMove(st,{type:'wall',wr:2,wc:4,ori:e.ORI_H});
  assert.deepEqual(e.generatePawnMoves(st,0).filter(m=>m.isDiagJump).map(m=>m.to).sort(),[30,32]);
  st=e.createInitialState(2);st.pawns[0]=72;
  st=e.applyMove(st,{type:'wall',wr:7,wc:0,ori:e.ORI_H});
  assert.equal(e.checkWallPlacement(st,7,1,e.ORI_V,st.turn).legal,false);
}
function curling() {
  const e=engine('curling','createCurlingEngineModule');
  const simulate=(sign,sweep,hz) => {
    const stone=e.makeStone(1,e.TEAM_RED,0,e.RELEASE_Z,false);
    e.launchStone(stone,{aimX:0,weight:.45,curlSign:sign});
    let acc=0;
    for(let frame=0;frame<hz*120;frame++) {
      acc+=1/hz;
      while(acc>=1/200) {
        acc-=1/200;
        if(!e.stepCurlingSubstep([stone],1/200,sweep,1,null)) return stone;
      }
    }
    throw Error('Stone failed to settle');
  };
  const left=simulate(-1,0,30),right=simulate(1,0,30),swept=simulate(1,1,30);
  // World units are metres. Mirror and frame-scheduling tolerance 0.01 mm.
  assert(Math.abs(left.x+right.x)<1e-5 && Math.abs(left.z-right.z)<1e-5);
  assert(swept.z<right.z && Math.abs(swept.x)<Math.abs(right.x));
  for(const hz of [60,120,240]) assert.deepEqual(simulate(1,0,hz),right);
  // The third Academy fixture starts with two opposing stones inside the house.
  const takeout = e.CURLING_ACADEMY[2];
  function doubleAt(hz) {
    const stones = takeout.setup(), delivered = e.makeStone(100,e.TEAM_RED,0,e.RELEASE_Z,false);
    stones.push(delivered);
    e.launchStone(delivered,{aimX:-.47,weight:1,curlSign:1});
    let acc=0;
    for(let frame=0;frame<hz*120;frame++){
      acc+=1/hz;
      while(acc>=1/200){
        acc-=1/200;
        if(!e.stepCurlingSubstep(stones,1/200,0,100,null)){
          const score=e.computeHouseScore(stones);
          assert(takeout.check(stones,score).ok);
          return {points:score.points,order:score.rankedInHouse.map(s=>s.id)};
        }
      }
    }
    assert.fail('Double takeout failed to settle');
  }
  const first=doubleAt(30);
  for(const hz of [60,144,360])assert.deepEqual(doubleAt(hz),first);
  const guard=e.makeStone(1,e.TEAM_GOLD,0,-1,true);
  const delivery=e.makeStone(2,e.TEAM_RED,0,e.BUTTON_Z,true);
  const early=e.adjudicateSettledShot([guard],[delivery],2,4,5);
  assert(early.fgzViolation);assert.deepEqual(early.finalStones,[guard]);
  assert(!e.adjudicateSettledShot([guard],[delivery],2,5,5).fgzViolation);
  const rock=(id,team,x)=>e.makeStone(id,team,x,e.BUTTON_Z,true);
  assert.equal(e.computeHouseScore([rock(1,0,.2),rock(2,1,-.2)]).points,0);
  assert.equal(e.computeHouseScore([rock(1,0,.1),rock(2,0,.2),rock(3,1,.3)]).points,2);
  assert.equal(e.computeHouseScore([rock(1,0,e.R_12FT+e.STONE_R)]).points,1);
  assert.equal(e.computeHouseScore([rock(1,0,e.R_12FT+e.STONE_R+.01)]).points,0);
}
for (const check of [chess,go,backgammon,quoridor,curling]) {check(); console.log(check.name + ' fixtures passed');}

// Project square centers into both cameras, then pick through the actual raycaster.
{
  const source=fs.readFileSync('satranc-3d-grandmaster.html','utf8');
  const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)+1));
  const check=new Function('assert',section('  function mat4Identity','  function mat4ComposeTRS')
    +section('  function sqToWorld','  // ===================== PROCEDURAL')
    +section('  function screenToWorldRay','  // Spawn 3D Capture')+`
    const rect={left:23,top:41,width:450,height:390};
    const canvas={getBoundingClientRect:()=>rect},scene={board:new Int8Array(64)};
    const mInvVP=mat4Identity(),vp=mat4Identity(),view=mat4Identity(),proj=mat4Identity();
    for(const sign of [-1,1]){
      mat4LookAt(view,[0,12,8*sign],[0,0,0],[0,1,0]);
      mat4Perspective(proj,0.9,rect.width/rect.height,0.25,58);
      mat4Multiply(vp,proj,view);mat4Invert(mInvVP,vp);
      for(let sq=0;sq<64;sq++){
        const [x,,z]=sqToWorld(sq),w=vp[3]*x+vp[11]*z+vp[15];
        const ndcX=(vp[0]*x+vp[8]*z+vp[12])/w,ndcY=(vp[1]*x+vp[9]*z+vp[13])/w;
        const hit=pickSquareAtScreen(rect.left+(ndcX+1)*rect.width/2,rect.top+(1-ndcY)*rect.height/2,0);
        assert.equal(hit.sq,sq);
      }
    }`);
  check(assert);
  console.log('Chess projection and picking: 64/64 square centers in each orientation.');
}
