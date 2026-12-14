import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const entries=['index.html','404.html','legacy/index.html'];
const refPattern= /(["'])(\/legacy\/(?:js|css|classroom-assets)\/[\w-]+(?:\.p0-\d{8})?\.(?:js|css))(?:\?v=[\w.-]+)?\1/g;
const digest=b=>createHash('sha256').update(b).digest('hex').slice(0,16);
export function syncAssets(root, {check=false, versionAll=false}={}) {
  const read=p=>fs.readFileSync(path.join(root,p));
  const pending=new Map();
  const original=new Map(entries.map(p=>[p,read(p)]));
  assert.deepEqual(original.get('index.html'),original.get('404.html'),'root HTML parity');
  for(const [entry,bytes] of original){
    const html=bytes.toString();
    const seen=new Set();
    const updated=html.replace(refPattern,(whole,quote,url)=>{
      const target=url.slice(1), source=target.replace(/\.p0-\d{8}(?=\.(?:js|css)$)/,'');
      const data=read(source);
      assert.ok(data.length,'empty canonical asset: '+source);
      seen.add(source);
      let changed=false;
      if(target!==source){
        const current=fs.existsSync(path.join(root,target))?read(target):null;
        changed=!current||!current.equals(data);
        if(changed)pending.set(target,data);
      }
      // Hash every direct reference on the first run; subsequent runs are idempotent.
      if(versionAll||changed)return quote+url+'?v='+digest(data)+quote;
      return whole;
    });
    if(entry!=='legacy/index.html'){
      assert.ok(seen.has('legacy/classroom-assets/classroom.js'),'missing Classroom JS');
      assert.ok(seen.has('legacy/classroom-assets/classroom.css'),'missing Classroom CSS');
    }
    assert.ok(seen.has('legacy/js/i18n.js'),'missing localization entry');
    if(updated!==html)pending.set(entry,Buffer.from(updated));
  }
  if(check)assert.equal(pending.size,0,'stale release assets: '+[...pending.keys()].join(', '));
  else for(const [p,b] of pending)fs.writeFileSync(path.join(root,p),b);
  return [...pending.keys()];
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const check=process.argv.includes('--check');
  console.log(syncAssets(process.cwd(),{check,versionAll:true}).join('\n')||'Release assets synchronized');
}
