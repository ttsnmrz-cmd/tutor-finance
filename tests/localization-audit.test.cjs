const {test}=require('node:test');
const assert=require('node:assert/strict');
const {included,scan,additions}=require('../scripts/audit-localization.cjs');
test('scope excludes generated catalogs, tests and deferred admin modules',()=>{
 assert.ok(included('classroom-app/src/builder/ExercisePreview.tsx'));
 assert.ok(included('legacy/js/students.js'));
 assert.ok(included('legacy/supabase/functions/notify-payment/index.ts'));
 for(const f of ['classroom-app/src/i18n/shared-messages.generated.ts','classroom-app/src/i18n/translations.ts','legacy/js/i18n.js','legacy/js/platform-admin.js','legacy/js/system-health.js','classroom-app/tests/staging/test.tsx','legacy/supabase/functions/platform-admin-invite/index.ts'])assert.equal(included(f),false,f);
});
test('literal and dynamic candidates, missing direct IDs and old fallback are distinguished',()=>{
 const src=["import {t} from '../i18n';","const a=ui('Save');","const b=ru?'Сохранить':'Save';","const c=t('common.save');","const d=t('common.unknown');","const e=window.ppSharedMessage?.('common.save')??homeworkText('Save','Сохранить');","const f=ui(label);",'<button aria-label="Close">Close</button>'].join('\n');
 const found=scan('example.tsx',src,{'common.save':'Save'});
 assert.deepEqual(found.filter(x=>x.kind==='legacy-call').map(x=>x.label),['ui: Save']);
 assert.ok(found.some(x=>x.kind==='dynamic-ui'&&x.label==='label'));
 assert.ok(found.some(x=>x.kind==='bilingual-branch'));
 assert.ok(found.some(x=>x.kind==='literal-attribute'));
 assert.ok(found.some(x=>x.kind==='literal-markup'));
 assert.deepEqual(found.filter(x=>x.kind==='missing-shared-id').map(x=>x.label),['common.unknown']);
});
test('new occurrences are counted independently of moved line numbers',()=>{
 const a=scan('x.tsx',"ui('Save');\nui('Close');");
 const b=scan('x.tsx',"\nui('Close');\nui('Save');\nui('Save');\nui('New');");
 assert.deepEqual(additions(a,b).map(x=>x.label),['ui: Save','ui: New']);
 assert.deepEqual(additions(b,a),[]);
});
