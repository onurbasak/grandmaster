'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(process.env.REPORT_DIR, process.env.GM_BROWSER);
const games = {index:'Lobi',satranc:'Satranç',go:'Go',tavla:'Tavla',quoridor:'Quoridor',bilardo:'Bilardo',curling:'Curling'};
const phases = {opening:'Açılış',result:'Sonuç',decision:'Ders',resume:'Kayıttan devam','text-200':'%200 metin'};
const pairs = [];
const candidate = path.join(root,'candidate');
if (fs.existsSync(candidate)) for (const file of fs.readdirSync(candidate)) {
  const match = /^([a-z]+)(?:-3d-grandmaster)?\.html-(\d+x\d+)-(opening|result|decision|resume|text-200)\.png$/.exec(file);
  if (!match || !fs.existsSync(path.join(root,'reference',file))) continue;
  const title = games[match[1]]+' · '+match[2]+' · '+phases[match[3]];
  pairs.push('<section><h2>'+title+'</h2><div>'+[['reference','c8ba447'],['candidate','Aday']].map(([dir,label])=>
    '<figure><figcaption>'+label+'</figcaption><a href="'+dir+'/'+file+'"><img loading="lazy" alt="'+title+' · '+label+'" src="'+dir+'/'+file+'"></a></figure>').join('')+'</div></section>');
}
if (pairs.length) fs.writeFileSync(path.join(root,'karsilastirma.html'),
  '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sahne karşılaştırmaları</title><style>body{max-width:90rem;margin:auto;padding:1rem;font:1rem system-ui}section div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}figure{margin:0}img{max-width:100%;height:auto}figcaption{margin:.5rem 0}</style><h1>Sahne karşılaştırmaları</h1>'+pairs.join('\n')+'</html>');
console.log(pairs.length+' karşılaştırmalı görüntü çifti');
