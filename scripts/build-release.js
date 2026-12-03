'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
process.chdir(path.resolve(__dirname, '..'));
const runtime = fs.readFileSync(path.join(__dirname, 'offline-runtime.js'), 'utf8');
const files = fs.readdirSync('.').filter(name => name.endsWith('.html')).sort();
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const output = source.replace(/\/\/ BEGIN OFFLINE RUNTIME\n[\s\S]*?\/\/ END OFFLINE RUNTIME/, () =>
    '// BEGIN OFFLINE RUNTIME\n' + runtime + '// END OFFLINE RUNTIME');
  if (output !== source) fs.writeFileSync(file, output);
}
const hub = fs.readFileSync('index.html', 'utf8').replace(/(id="spotCat"[^>]*>[^<·]*· )[^·]+/,
  (_, prefix) => prefix + Math.round(fs.statSync('satranc-3d-grandmaster.html').size / 1024) + ' KiB ');
fs.writeFileSync('index.html', hub.replace(/(file: '([^']+)',\s*sizeKb: ')[^']+/g,
  (_, prefix, file) => prefix + Math.round(fs.statSync(file).size / 1024) + ' KiB'));
const hashes = Object.fromEntries(files.concat('manifest.webmanifest').map(file =>
  [file, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));
const worker = fs.readFileSync('sw.js', 'utf8').replace(/^const HASHES = .*;$/m,
  'const HASHES = ' + JSON.stringify(hashes) + ';');
fs.writeFileSync('sw.js', worker);
