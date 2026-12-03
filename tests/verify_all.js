'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {spawn,spawnSync} = require('node:child_process');
const root = path.resolve(__dirname,'..');
process.chdir(root);
const destination = path.resolve(process.env.REPORT_DIR || path.join(__dirname,'results'));
fs.mkdirSync(destination,{recursive:true});
const quick = process.argv.includes('--quick');
const engines = process.env.GM_BROWSER ? [process.env.GM_BROWSER] : ['chromium','webkit'];
assert(engines.every(engine => ['chromium','webkit'].includes(engine)));
const seed = process.env.GM_SEED || '3201';
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const hashes = Object.fromEntries(fs.readdirSync('.').filter(f=>f.endsWith('.html')).map(f=>[f,digest(fs.readFileSync(f))]));
const report = {version:'candidate',time:new Date().toISOString(),node:process.version,platform:process.platform,
  architecture:process.arch,seed,hashes,checks:[],physicalDevice:'unmeasured',performance:'unmeasured'};
async function run(name,file,env={}) {
  console.log('RUNNING',name);
  const child=spawn(process.execPath,[path.join(__dirname,file)],{env:{...process.env,GM_SEED:seed,...env},stdio:['ignore','pipe','pipe']});
  let log='', timer;
  const armWatchdog = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const message='No progress for 4 minutes: '+name+'\n';
      log+=message;
      process.stderr.write(message);
      child.kill('SIGKILL');
    },240000);
  };
  armWatchdog();
  for(const [stream,destination] of [[child.stdout,process.stdout],[child.stderr,process.stderr]]){
    stream.setEncoding('utf8');
    stream.on('data',chunk=>{armWatchdog();log+=chunk;destination.write(chunk);});
  }
  const exitCode=await new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',resolve);
  });
  clearTimeout(timer);
  const output=log.replaceAll(root,'<project>').trim();
  const unavailable=exitCode===2 || file==='browser.js' && /listen EPERM|DevTools connect timeout|spawn .*ENOENT|Chrome exited:/.test(output);
  const status=exitCode===0?'passed':unavailable?'unavailable':'failed';
  report.checks.push({name,status,output});
  console.log(status.toUpperCase(),name);
  return status;
}
async function main() {
  const baseline = fs.mkdtempSync(path.join(os.tmpdir(),'gm-baseline-'));
  try {
    const deployed = process.env.GM_DEPLOYED_REFERENCE;
    const reference = deployed ? path.resolve(deployed) : path.join(baseline,'v4');
    if (!deployed) {
      fs.mkdirSync(reference);
      for (const [archive,dir] of [['v3.2.tar.gz',baseline],['v4/source.tar.gz',reference]]) {
        const result = spawnSync('tar',['-xzf',path.join(__dirname,'baseline',archive),'-C',dir]);
        assert.equal(result.status,0);
      }
    }
    for(const [dir,manifest] of [[reference,'v4/SHA256SUMS'], ...(!deployed ? [[baseline,'v3.2.sha256']] : [])]){
      for(const line of fs.readFileSync(path.join(__dirname,'baseline',manifest),'utf8').trim().split('\n')){
        const [hash,file]=line.split(/\s+/);
        // Pages ships the runtime inline in each verified HTML document.
        if(deployed && file==='scripts/offline-runtime.js') continue;
        assert.equal(digest(fs.readFileSync(path.join(dir,file))),hash,file);
      }
    }
    const legacy=deployed ? reference : baseline;
    for (const file of ['engines.js','audio.cjs','billiards.cjs','backgammon.cjs','go.cjs','matches.js','recovery.js']) await run(file,file,{GM_REFERENCE:legacy});
    await run('Fixed-budget Academy comparison','strength.js',{GM_REFERENCE:legacy,GM_REFERENCE_LABEL:deployed?'deployed':'3.2',REPORT_DIR:destination});
    await run('Frozen tactical positions','positions.js',{GM_REFERENCE:reference,REPORT_DIR:destination});
    const performance = {};
    for (const engine of engines) {
      const results = {};
      for (const [version,source] of (quick ? [['candidate',root]] : [['reference',reference],['candidate',root]])) {
        const folder=path.join(destination,engine,version);
        const status=await run(version+' '+engine+(quick?' · 7 smoke trials':' · 42 viewports × 5 runs'),'matrix.js',
          {GM_SOURCE:source,GM_QUICK:quick?'1':'0',GM_RELEASE:version,GM_BROWSER:engine,REPORT_DIR:folder});
        if(status==='passed')results[version]=JSON.parse(fs.readFileSync(path.join(folder,'browser.json'))).metrics;
      }
      if(!results.reference || !results.candidate) {performance[engine]='unmeasured';continue;}
      function compare(before,after) {
        const changes=[];
        for(const old of before){
          const current=after.find(r=>r.file===old.file && r.width===old.width && r.height===old.height);
          for(const metric of ['p95FrameMs','p95InputMs']){
            if(current[metric]>1.1*old[metric]) changes.push({file:old.file,width:old.width,metric,before:old[metric],after:current[metric]});
          }
        }
        return changes;
      }
      const initial=compare(results.reference,results.candidate);
      let confirmed=[];
      // Repeat flagged scenes on this runner, reversing order to control for warm-up.
      for(const width of new Set(initial.map(r=>r.width))){
        const flagged=initial.filter(r=>r.width===width);
        const files=[...new Set(flagged.map(r=>r.file))].join(',');
        const repeat={};
        for(const [version,source] of [['candidate',root],['reference',reference]]){
          const folder=path.join(destination,engine,'repeat-'+width,version);
          const status=await run(version+' '+engine+' p95 repeat at '+width,'matrix.js',{
            GM_SOURCE:source,GM_RELEASE:version,GM_BROWSER:engine,GM_FILES:files,GM_WIDTH:String(width),REPORT_DIR:folder});
          if(status==='passed') repeat[version]=JSON.parse(fs.readFileSync(path.join(folder,'browser.json'))).metrics;
        }
        if(repeat.reference && repeat.candidate) {
          confirmed.push(...compare(repeat.reference,repeat.candidate).filter(r=>
            flagged.some(first=>first.file===r.file && first.metric===r.metric)));
        }
      }
      for(const hit of confirmed) console.log('Confirmed p95 regression',JSON.stringify(hit));
      performance[engine]={initial,confirmed};
      report.checks.push({name:engine+' repeated same-device p95',status:confirmed.length?'failed':'passed'});
    }
    report.performance=performance;
    if (engines.includes('chromium') && (!process.env.GM_WIDTH || process.env.GM_WIDTH==='390')) await run('Chromium HTTP, offline and recovery','browser.js',{GM_QUICK:quick?'1':'0',GM_SOURCE:root,GM_REFERENCE:reference,REPORT_DIR:path.join(destination,'http')});
  } finally {
    fs.rmSync(baseline,{recursive:true,force:true});
    fs.writeFileSync(path.join(destination,'verification.json'),JSON.stringify(report,null,2)+'\n');
  }
  console.log('Evidence:',path.relative(root,path.join(destination,'verification.json')));
  process.exitCode=report.checks.some(r=>r.status==='failed')?1:report.checks.some(r=>r.status==='unavailable')?2:0;
}
main().catch(error=>{console.error(error);process.exitCode=1;});
