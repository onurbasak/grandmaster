'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');


const engine = process.env.GM_BROWSER;
const root = process.env.GM_SOURCE;
const out = process.env.REPORT_DIR;
const seed = Number(process.env.GM_SEED || 3201);
const selectedFiles = process.env.GM_FILES?.split(',');
const files = fs.readdirSync(root).filter(f=>f.endsWith('.html') && (!selectedFiles || selectedFiles.includes(f))).sort();
assert(files.length,'No matrix files selected');
const quick = process.env.GM_QUICK === '1';
const repetitions = quick ? 1 : 5;
const sizes = quick ? [[390,844]] : [[360,640],[390,844],[844,390],[820,1180],[1024,768],[1440,900]];
const quantile = (values,q) => values.slice().sort((a,b)=>a-b)[Math.ceil(q*values.length)-1];

function instrument(seed) {
  Math.random = () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  for (const key of ['gm_mode','go_opp','bg_opp','cu_opp','qu_opp','pl_opp']) localStorage.setItem(key,'2p');
  // Production dice use rejection-sampled uint32 values; seed only that draw in the fixture.
  const secure = crypto.getRandomValues.bind(crypto);
  let dieSeed = seed;
  crypto.getRandomValues = array => {
    if (array instanceof Uint32Array && array.length === 1) {
      dieSeed = (Math.imul(1664525,dieSeed)+1013904223)>>>0;
      array[0]=dieSeed;
      return array;
    }
    return secure(array);
  };
  window.drawCount = 0;
  for (const gl of [window.WebGLRenderingContext,window.WebGL2RenderingContext]) {
    if (!gl) continue;
    for (const method of ['drawElements','drawArrays']) {
      const draw = gl.prototype[method];
      gl.prototype[method] = function(...args) {
        window.drawCount++;
        return draw.apply(this,args);
      };
    }
  }
}

// Render twelve simultaneous impacts into PCM to inspect the mixed waveform.
async function impactPeak(page,file,game) {
  const html=fs.readFileSync(path.join(root,file),'utf8');
  const factory=/function (create(?:Pool|Bg|Curling)AudioModule)\(/.exec(html);
  if (!factory) return null;
  const output=html.includes('function connectAudioOutput') ? html.slice(html.indexOf('  function connectAudioOutput'),html.indexOf('  function preference'))+'\ngmRuntime.connectAudioOutput=connectAudioOutput;\n' : '';
  const source=output+html.slice(factory.index,html.indexOf('\nfunction ',factory.index+1));
  return page.evaluate(async({source,name,game})=>{
    const context=new OfflineAudioContext(2,48000,48000);
    const mockWindow={AudioContext:function(){return context;},addEventListener(){}};
    const audio=new Function('window','document','gmRuntime',source+'\nreturn '+name+'()')(
      mockWindow,{hidden:false,addEventListener(){}},{haptics:()=>false});
    for(let i=0;i<12;i++){
      if(game==='tavla')audio.playCheckerStep(0,0,true,0,null);
      else if(game==='curling')audio.playGraniteCollision(0,0,2,null);
      else if(i%2)audio.playBallCollision(0,0,6,null);
      else audio.playRailHit(0,0,6,null);
    }
    const buffer=await context.startRendering();
    let peak=0,tailPeak=0;
    for(let c=0;c<buffer.numberOfChannels;c++){
      const channel=buffer.getChannelData(c);
      for(let i=0;i<channel.length;i++){
        const value=Math.abs(channel[i]);peak=Math.max(peak,value);
        if(i>43200)tailPeak=Math.max(tailPeak,value);
      }
    }
    return {peak,tailPeak};
  },{source,name:factory[1],game});
}

async function playFirstLesson(page,game) {
  const headline = page.locator('#xaiHeadline');
  const opening = await headline.textContent();
  if (game === 'bilardo' || game === 'curling') {
    await page.evaluate(()=>document.activeElement.blur());
    await page.keyboard.press('Space');
  } else if (game === 'go') {
    await page.evaluate(()=>document.activeElement.blur());
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Shift+ArrowDown');
    await page.locator('#btnConfirmPlace').click();
  } else {
    const picker=page.locator('#keyboardMove');
    if (!await picker.evaluate(el=>el.open)) await picker.locator('summary').click();
    const select=picker.locator('select');
    if(game==='tavla'){
      for(const value of ['8/5/3','6/5/1']){
        await select.selectOption(value);
        await picker.locator('button').click();
      }
    } else {
      const option = game==='quoridor' ? 'd9' : /d8/;
      await select.locator('option').first().waitFor({state:'attached'});
      const choices=await select.locator('option').allTextContents();
      const label=choices.find(text=>typeof option==='string'?text===option:option.test(text));
      assert(label,'Lesson move missing: '+choices.join(', '));
      await select.selectOption({label});
      await picker.locator('button').click();
    }
  }
  await page.waitForFunction(before=>{
    const current=document.querySelector('#xaiHeadline').textContent;
    return current!==before && /[çÇ]öz|[bB]aşar|[tT]amam|[dD]ene|[hH]edef|[tT]ercih/i.test(current);
  },opening,{timeout:90000});
  return opening;
}

async function trial(browser,file,width,height,iteration) {
  const ctx = await browser.newContext({viewport:{width,height},serviceWorkers:'block',deviceScaleFactor:width<1000?2:1,hasTouch:width<1000,isMobile:width<1000});
  const deadline = setTimeout(() => ctx.close().catch(()=>{}), 180000);
  let page;
  try {
    await ctx.addInitScript(instrument,seed);
    page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(30000);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
    await page.route('https://grandmaster.test/**', route => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (files.includes(name) || name === 'manifest.webmanifest') return route.fulfill({path:path.join(root,name)});
      return route.fulfill({status:204});
    });
    await page.goto('https://grandmaster.test/'+file,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.drawCount>0);
    const game = file.split('-')[0], lobby = file==='index.html';
    const canvas = page.locator(lobby?'#heroCanvas':'#glCanvas');
    // Give finite entrance animations time to finish before measuring idle.
    await page.waitForFunction(()=>{
      const t=performance.now();
      if(window.lastCount!==drawCount){window.lastCount=drawCount;window.lastDraw=t;}
      return t-window.lastDraw>400;
    },null,{timeout:20000});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow');
    const idleDraws = await page.evaluate(async()=>{
      const before=drawCount;
      await new Promise(resolve=>setTimeout(resolve,500));
      return drawCount-before;
    });
    assert.equal(idleDraws,0,'Idle draw count');
    if (!iteration) await page.screenshot({path:path.join(out,file+'-'+width+'x'+height+'-opening.png')});
    // Run the same zoom gesture, camera and duration in both versions.
    const frames = await canvas.evaluate(async el=>{
      const frames=[], start=window.drawCount;
      let last=await new Promise(requestAnimationFrame);
      for(let i=0;i<48;i++){
        el.dispatchEvent(new WheelEvent('wheel',{deltaY:i<24?8:-8,cancelable:true}));
        const now=await new Promise(requestAnimationFrame);
        frames.push(now-last);last=now;
      }
      if(window.drawCount-start<48)throw Error('Camera did not render throughout zoom');
      return frames;
    });
    const picker = ['satranc','tavla'].includes(game);
    if(picker){
      if(game==='tavla') await page.locator('#btnRollDice').click();
      await page.locator('#keyboardMove summary').click();
      await page.waitForFunction(()=>document.querySelector('#keyboardMove select')?.options.length);
    }
    const key = lobby?'2':game==='go'?'ArrowUp':['curling','bilardo'].includes(game)?'Space':null;
    if(game==='go')await page.keyboard.down('Shift');
    const button = game==='quoridor'?'#btnRotateWall':'#keyboardMove button';
    if(key)await page.evaluate(()=>document.activeElement.blur());
    // Start at the trusted command. The next animation frame after a new WebGL
    // draw bounds first visible feedback. It includes frame scheduling delay.
    await page.evaluate(event=>{
      window.addEventListener(event,e=>{
        if(!e.isTrusted)return;
        const before=drawCount,start=e.timeStamp;
        function painted(){
          if(drawCount>before)window.feedbackMs=performance.now()-start;
          else requestAnimationFrame(painted);
        }
        requestAnimationFrame(painted);
      },{once:true,capture:true});
    },key?'keydown':'click');
    if(key) await page.keyboard.press(key);
    else if(width<1000) await page.locator(button).tap();
    else await page.locator(button).click();
    await page.waitForFunction(()=>Number.isFinite(window.feedbackMs));
    if(game==='go'){
      await page.keyboard.up('Shift');
      await page.locator('#btnConfirmPlace').click();
    }
    if(game==='quoridor'){
      await page.locator('#ghostInfoPill').waitFor();
      await page.locator('#btnConfirmWall').click();
    }
    if(lobby) assert(!(await page.locator('#spotTitle').innerText()).includes('Satranç'));
    else await page.waitForFunction(game=>{
      const s=JSON.parse(localStorage.getItem('gm_session_'+game))?.state;
      if(!s)return false;
      if(game==='tavla')return s.game.playedSteps.length || s.game.turnHistory.length;
      return (s.moves || s.records || s.table?.shotHistory || s.match?.shotHistory)?.length>0;
    },game,{timeout:60000});
    if(!iteration){
      const prefix=path.join(out,file+'-'+width+'x'+height);
      await page.screenshot({path:prefix+'-result.png'});
      if (!lobby) {
        const savedHistory = () => page.evaluate(game=>{
          const s=JSON.parse(localStorage.getItem('gm_session_'+game)).state;
          return s.moves || s.records || s.table?.shotHistory || s.match?.shotHistory ||
            [s.game.playedSteps,s.game.turnHistory,s.game.d1,s.game.d2];
        },game);
        // A move is saved immediately. Its timed coach search commits a second snapshot.
        if(game==='satranc' && process.env.GM_RELEASE==='candidate'){
          await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gm_session_satranc')).state.moves.at(-1)?.analysisComplete);
        }
        // Capture latency before navigating away from the measured document.
        const latency=await page.evaluate(()=>window.feedbackMs);
        await page.reload({waitUntil:'domcontentloaded'});
        // pagehide flushes storage. Compare with the exact snapshot offered for resume.
        const history=await savedHistory();
        await page.getByRole('button',{name:'Maça devam et'}).click();
        assert.deepEqual(await savedHistory(),history);
        await page.screenshot({path:prefix+'-resume.png'});
        const opener=page.locator('#btnOpenAcademy');
        await opener.focus();await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        assert(await opener.evaluate(el=>document.activeElement===el),'Modal focus return');
        await opener.click();
        await page.locator('#academyList button').first().click();
        await page.locator('#retryLesson').waitFor();
        await page.screenshot({path:prefix+'-decision.png'});
        // Exercise a complete keyboard lesson with enlarged text and reduced motion.
        // Keep this outside the latency sample and use the same settings on both builds.
        if (width === 390) {
          await page.emulateMedia({reducedMotion:'reduce'});
          await page.evaluate(() => {
            const elements = Array.from(document.querySelectorAll('body *')).filter(el=>el instanceof HTMLElement && Array.from(el.childNodes).some(n=>n.nodeType===Node.TEXT_NODE && n.textContent.trim()));
            const sizes = elements.map(el=>parseFloat(getComputedStyle(el).fontSize));
            elements.forEach((el,i)=>el.style.fontSize = (sizes[i]*2)+'px');
          });
          await page.screenshot({path:prefix+'-text-200.png'});
        }
        const lessonOpening = width===390 ? await playFirstLesson(page,game) : null;
        await page.locator('#retryLesson').click();
        if(lessonOpening) await page.waitForFunction(text=>document.querySelector('#xaiHeadline').textContent===text,lessonOpening);
        assert.deepEqual(errors,[]);
        if(game==='satranc' && width===390 && process.env.GM_RELEASE==='candidate'){
          // Interrupt after the trusted move handler. Pagehide must flush the pending analysis.
          // Delay delivery of the real search result in this one document. Fast workers
          // can otherwise finish before WebKit dispatches pagehide for the navigation.
          const marker='const runner = createResilientEngineRunner(createChessEngineModule, eng);';
          const source=fs.readFileSync(path.join(root,file),'utf8');
          assert(source.includes(marker),'Chess search runner changed');
          await page.route('https://grandmaster.test/'+file,route=>route.fulfill({
            contentType:'text/html; charset=utf-8',
            body:source.replace(marker,marker+`
              const searchBeforeReload = runner.search.bind(runner);
              runner.search = async opts => {
                const result = await searchBeforeReload(opts);
                if (window.holdCoachResult) await new Promise(resolve => setTimeout(resolve, 10000));
                return result;
              };`)
          }),{times:1});
          await page.reload();
          await page.getByRole('button',{name:'Yeni maç',exact:true}).click();
          const picker=page.locator('#keyboardMove');
          if(!await picker.evaluate(el=>el.open)) await picker.locator('summary').click();
          await picker.locator('option').first().waitFor({state:'attached'});
          await picker.locator('button').evaluate(button=>{
            window.holdCoachResult=true;
            button.addEventListener('click',()=>location.reload(),{once:true});
          });
          await Promise.all([
            page.waitForNavigation({waitUntil:'domcontentloaded'}),
            picker.locator('button').click()
          ]);
          const interrupted=await page.evaluate(()=>{
            const moves=JSON.parse(localStorage.getItem('gm_session_satranc')).state.moves;
            return moves.map(move=>({uci:move.uci,complete:move.analysisComplete}));
          });
          assert.equal(interrupted.length,1,'Lost interrupted move');
          assert.equal(interrupted[0].complete,false,'Expected a pending coach analysis');
          await page.getByRole('button',{name:'Maça devam et'}).click();
          await page.waitForFunction(uci=>{
            const moves=JSON.parse(localStorage.getItem('gm_session_satranc')).state.moves;
            return moves.length===1 && moves[0].uci===uci && moves[0].analysisComplete;
          },interrupted[0].uci);
        }
        const audio=width===390 ? await impactPeak(page,file,game) : null;
        if(audio){
          assert(audio.peak>0 && Number.isFinite(audio.peak),'Empty audio waveform');
          if(process.env.GM_RELEASE==='candidate')assert(audio.peak<10**(-1/20) && audio.tailPeak<audio.peak*.05,'Impact peak or decay '+JSON.stringify(audio));
        }
        return {frames,input:latency,idleDraws,audio};
      }
    }
    assert.deepEqual(errors,[]);
    return {frames, input:await page.evaluate(()=>window.feedbackMs), idleDraws};
   } catch(error) {
    const prefix = path.join(out,file+'-'+width+'x'+height+'-'+iteration+'-failure');
    if(page && !page.isClosed()){
      await page.screenshot({path:prefix+'.png',timeout:3000}).catch(()=>{});
    }
    fs.writeFileSync(prefix+'.txt',String(error.stack || error));
    throw error;
  } finally {clearTimeout(deadline);await ctx.close();}
}

async function main() {
  let browser;
  try {
    const driver=require('playwright');
    const opts=engine==='chromium' && process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{};
    browser=await driver[engine].launch(opts);
  } catch(error) {
    console.error('Browser unavailable:',String(error).split('\n')[0]);process.exitCode=2;return;
  }
  fs.mkdirSync(out,{recursive:true});
  const metrics=[];
  try {
    if(process.env.GM_RELEASE==='candidate'){
      const {fixtures}=require('./audio.cjs');
      const {renderEffects}=require('./audio-render.cjs');
      const page=await browser.newPage();
      try {
        const effects=await page.evaluate(renderEffects,fixtures());
        fs.writeFileSync(path.join(out,'audio.json'),JSON.stringify(effects,null,2));
        console.log('Rendered',effects.length,'audio effects');
      } finally {await page.close();}
    }
    const selectedSizes=process.env.GM_WIDTH ? sizes.filter(([width])=>width===Number(process.env.GM_WIDTH)) : sizes;
    assert(selectedSizes.length,'Unknown matrix viewport');
    for(const file of files) for(const [width,height] of selectedSizes){
      const row={file,width,height,runs:[]};
      try {
        for(let i=0;i<repetitions;i++){
          console.log(`[${metrics.length+1}/${files.length*selectedSizes.length}] ${file} ${width}×${height} · ${i+1}/${repetitions}`);
          row.runs.push(await trial(browser,file,width,height,i));
        }
        const frames=row.runs.flatMap(r=>r.frames),latencies=row.runs.map(r=>r.input);
        Object.assign(row,{medianFrameMs:quantile(frames,.5),p95FrameMs:quantile(frames,.95),
          medianInputMs:quantile(latencies,.5),p95InputMs:quantile(latencies,.95),status:'passed'});
      } catch(error){row.status='failed';row.error=String(error);process.exitCode=1;}
      metrics.push(row);
      fs.writeFileSync(path.join(out,'browser.json'),JSON.stringify({engine,version:browser.version(),seed,metrics},null,2));
      console.log(row.status,file,width,height,row.error||'');
    }
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
