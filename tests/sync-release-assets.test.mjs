import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {syncAssets} from '../scripts/sync-release-assets.mjs';
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pp-assets-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const put=(p,s)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),s)};
 const get=p=>fs.readFileSync(path.join(root,p),'utf8');
 const html='<script src="/legacy/classroom-assets/classroom.p0-20261214.js?v=old"></script><link href="/legacy/classroom-assets/classroom.css?v=old"><script src="/legacy/js/i18n.p0-20261214.js?v=old"></script>';
 put('index.html',html);put('404.html',html);put('legacy/index.html','<script src="/legacy/js/i18n.p0-20261214.js?v=old"></script>');
 put('legacy/classroom-assets/classroom.js','new js');put('legacy/classroom-assets/classroom.css','new css');put('legacy/js/i18n.js','new locale');
 put('legacy/classroom-assets/classroom.p0-20261214.js','old js');put('legacy/js/i18n.p0-20261214.js','old locale');
 return {root,put,get};
}
test('stale dated aliases repaired, canonical URLs versioned, root parity and idempotence',t=>{
 const {root,get,put}=fixture(t);
 assert.throws(()=>syncAssets(root,{check:true,versionAll:true}),/stale release/);
 assert.equal(get('legacy/js/i18n.p0-20261214.js'),'old locale');
 syncAssets(root,{versionAll:true});
 assert.equal(get('legacy/js/i18n.p0-20261214.js'),'new locale');
 assert.equal(get('legacy/classroom-assets/classroom.p0-20261214.js'),'new js');
 assert.equal(get('index.html'),get('404.html'));
 assert.match(get('index.html'),/classroom\.css\?v=[a-f0-9]{16}/);
 assert.deepEqual(syncAssets(root,{check:true,versionAll:true}),[]);
 assert.deepEqual(syncAssets(root,{versionAll:true}),[]);
 put('legacy/js/i18n.js','next locale');
 assert.throws(()=>syncAssets(root,{check:true,versionAll:true}),/stale release/);
 syncAssets(root,{versionAll:true});
 assert.equal(get('legacy/js/i18n.p0-20261214.js'),'next locale');
});
test('missing alias recreated; missing or empty canonical and mismatched roots fail before writes',t=>{
 const {root,put,get}=fixture(t);
 fs.unlinkSync(path.join(root,'legacy/js/i18n.p0-20261214.js'));
 syncAssets(root,{versionAll:true});
 assert.equal(get('legacy/js/i18n.p0-20261214.js'),'new locale');
 put('legacy/js/i18n.js','');
 assert.throws(()=>syncAssets(root,{versionAll:true}),/empty canonical/);
 put('legacy/js/i18n.js','restored');
 put('404.html','different');
 assert.throws(()=>syncAssets(root,{versionAll:true}),/root HTML parity/);
});
