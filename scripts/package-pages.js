'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname,'..');
const output = path.join(root,'release','pages');
const worker = fs.readFileSync(path.join(root,'sw.js'),'utf8');
const hashes = JSON.parse(/^const HASHES = (.*);$/m.exec(worker)[1]);
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const files = Object.keys(hashes).concat('sw.js');
assert.deepEqual(Object.keys(hashes).sort(),fs.readdirSync(root).filter(f=>f.endsWith('.html') || f==='manifest.webmanifest').sort());
fs.mkdirSync(output,{recursive:true});
for (const file of fs.readdirSync(output)) assert(files.includes(file),'Unexpected Pages file '+file);
for (const file of files) {
  const bytes=fs.readFileSync(path.join(root,file));
  if(file!=='sw.js') assert.equal(digest(bytes),hashes[file],file+' differs from worker manifest');
  fs.writeFileSync(path.join(output,file),bytes);
  assert.equal(digest(fs.readFileSync(path.join(output,file))),digest(bytes));
}
fs.writeFileSync(path.join(output,'..','SHA256SUMS'),files.map(f=>digest(fs.readFileSync(path.join(output,f)))+'  '+f).join('\n')+'\n');
