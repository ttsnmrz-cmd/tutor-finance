import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');

test('student gets static artwork before T-5; teacher device check remains hidden; panel only mounts at T-5',()=>{
 const source=read('../src/embed.tsx');
 const code=source.slice(source.indexOf(' function mountVideo('),source.indexOf(' videoWindow.mountProfiProfitStudentVideo'));
 const script=code.replace('target: HTMLElement, startsAt: number, panel: React.ComponentProps<typeof LessonVideoPanel>','target, startsAt, panel').replace('let timer: number | undefined;','let timer;').replace('<LessonVideoPlaceholder/>',"React.createElement(LessonVideoPlaceholder)").replace('<LessonVideoPanel {...panel}/>',"React.createElement(LessonVideoPanel,panel)");
 let now=1000,scheduled,delay,cleared=false,unmounted=0;
 const mounted=[];
 const sandbox={setLanguage(){},normalizeLanguage(){},localStorage:{getItem(){}},
  Date:{now:()=>now},window:{setTimeout(fn,ms){scheduled=fn;delay=ms;return 7;}},
  clearTimeout(id){cleared=id===7;},createRoot(){return {render(node){mounted.push(node);},unmount(){unmounted++;}};},
  LessonVideoPanel:'panel',LessonVideoPlaceholder:'art',React:{createElement:(kind,props)=>({kind,props})}};
 vm.createContext(sandbox);vm.runInContext(script,sandbox);
 const start=now+6*60000,student={},teacher={};
 const cleanup=sandbox.mountVideo(student,start,{role:'student'});
 assert.equal(student.hidden,false);assert.equal(mounted.at(-1).kind,'art');assert.equal(delay,60000);
 const studentTimer=scheduled;
 const stopTeacher=sandbox.mountVideo(teacher,start,{role:'teacher'});
 assert.equal(teacher.hidden,true);assert.equal(mounted.length,1);
 now+=60000;studentTimer();assert.equal(student.hidden,false);assert.equal(mounted.at(-1).kind,'panel');
 assert.equal(mounted.at(-1).props.role,'student');
 cleanup();stopTeacher();assert.equal(student.hidden,true);assert.equal(unmounted,2);assert.ok(cleared);
});
test('existing navigation stays in exercise, teacher video in notes rail, student header and notes align to same resized column',()=>{
 const preview=read('../src/builder/ExercisePreview.tsx'), css=read('../src/builder/preview-layout.css'), legacy=read('../../legacy/js/app.js');
 const portal=preview.slice(preview.indexOf('const lessonHeader='),preview.indexOf('return <PlannedGameContext.Provider'));
 assert.ok(!portal.includes('NavigationArrow'));assert.ok(!portal.includes('<LessonVideoPanel'));
 assert.match(preview,/pp-teacher-video-rail">.*LessonVideoPanel.*PreviewNotes/);
 assert.match(css,/\.mb-preview-progress:has\(>\.pp-pace-overlay\)\s*\{\s*align-self:end/);
 assert.match(legacy,/--pp-live-main-width.*main\.getBoundingClientRect\(\)\.width/);
 assert.match(legacy,/rail\.append\(videoHost,notes\);notesTitle\.remove\(\)/);
});

 test('ordinary preview does not wait for live snapshot hydration before attaching the unified header',()=>{
 const preview=read('../src/builder/ExercisePreview.tsx');
 const effect=preview.slice(preview.indexOf('const [unifiedHeader'),preview.indexOf('if(!innerLessonScroll)return;',preview.indexOf('const [unifiedHeader')));
 assert.match(effect,/if\(!compactTeacherHeader\|\|\(serverEnabled&&!hydrated\)\)return;/);
 assert.match(effect,/\[compactTeacherHeader,serverEnabled,hydrated\]/);
 });

test('desktop layout accommodates typical browser zoom and uses the same breakpoint in CSS and JS',()=>{
 const preview=read('../src/builder/ExercisePreview.tsx'), css=read('../src/builder/preview-layout.css');
 assert.match(preview,/matchMedia\('\(min-width:1000px\)'\)/);
 assert.match(preview,/media.matches&&width>=620/);
 assert.match(css,/@media\(min-width:1000px\)\{\s*html\[data-theme\] #teacher-app[^\n]*#teacher-header\.app-header\[data-pp-unified-classroom\]/);
});

test('legacy flex shell is excluded from unified grid and menu and brand use disjoint cells',()=>{
 const css=read('../src/builder/preview-layout.css');
 assert.match(css,/#teacher-header:not\(\[data-pp-unified-classroom\]\):has\(\.pp-material-mode\)\{\s*display:flex!important/);
 assert.match(css,/#pp-mobile-menu\{\s*grid-row:1\/3;grid-column:1;/);
 assert.match(css,/\.app-header-brand\{\s*grid-row:1\/3;grid-column:2;/);
 assert.match(css,/\.pp-lesson-heading\{\s*grid-row:1;grid-column:3\/5;/);
 assert.match(css,/\.mb-preview-tools-row\{\s*grid-row:2;grid-column:3;/);
 assert.match(css,/\.pp-classroom-live-actions\{\s*grid-row:2;grid-column:4;/);
});

test('both idle call roles use the static snail once device check becomes available, and student video is compact',()=>{
 const panel=read('../src/live/video/LessonVideoPanel.tsx'), css=read('../src/live/video/lesson-video.css');
 assert.match(panel,/\{!active&&!preview&&<LessonVideoPlaceholder\/>\}/);
 assert.match(css,/data-video-idle\]>:is\(\.pp149-video-placeholder,\.pp149-tile\)\{\s*grid-column:1;grid-row:1;[^}]*min-height:110px;max-height:170px;aspect-ratio:16\/9/);
 assert.match(css,/data-video-role=student\].*max-height:170px;aspect-ratio:16\/9/);
});
test('mark persistence status and hover hints are independent of workspace flow',()=>{
 const marks=read('../src/builder/LessonTextMarks.tsx'),tools=read('../src/builder/PreviewWorkspaceTools.tsx'),css=read('../src/builder/selectionPopup.css');
 assert.match(marks,/className="mb-mark-sync-notice".*data-snapshot-unsaved/);
 assert.match(css,/\.mb-builder \.mb-mark-sync-notice\{position:fixed/);
 assert.doesNotMatch(tools,/showMarkTooltip|mb-mark-tooltip/);
 assert.doesNotMatch(css,/\.mb-mark-tooltip/);
});

test('unified rail uses centered brand divider, neutral material action and themed video controls',()=>{
 const css=read('../src/builder/preview-layout.css'),video=read('../src/live/video/lesson-video.css');
 assert.match(css,/grid-template-columns:36px max-content minmax\(0,1fr\)/);
 assert.match(css,/::after\{\s*content:"";position:static;grid-row:1\/3;grid-column:2/);
 assert.match(css,/\.mb-snapshot-toolbar button\.mb-snapshot-change\{\s*border:1px solid var\(--pp-shell-border/);
 assert.match(video,/--pp-video-surface:var\(--pp-classroom-surface/);
 assert.match(video,/background:var\(--pp-video-surface\);color:var\(--pp-video-ink\)/);
});

test('pre-call settings and join are accessible icon buttons; no admission on background settings',()=>{
 const panel=read('../src/live/video/LessonVideoPanel.tsx'),css=read('../src/live/video/lesson-video.css');
 assert.match(panel,/aria-label=\{preview\?stop:check\}.*<Icon kind="check"/);
 assert.match(panel,/aria-label=\{busy\?l.joining:l.join\}.*<Icon kind="join"/);
 assert.match(panel,/aria-label=\{t\('video.settings'\)\}.*<Icon kind="settings"/);
 assert.match(css,/grid-template-columns:minmax\(0,1fr\) 36px/);
 const settings=panel.slice(panel.indexOf('async function chooseBackground'),panel.indexOf('const local='));
 assert.doesNotMatch(settings,/admit\(|getUserMedia|createCallObject/);
});

test('compact student tools, stacked desktop brand, green join and themed left-facing video tooltips',()=>{
 const tools=read('../src/builder/PreviewWorkspaceTools.tsx'), css=read('../src/builder/preview-layout.css'), legacy=read('../../legacy/css/classroom-redesign.css'), panel=read('../src/live/video/LessonVideoPanel.tsx'), video=read('../src/live/video/lesson-video.css');
 assert.match(tools,/function VocabularyIcon.*M6 3h14v18/);
 assert.match(tools,/aria-label=\{label\} onClick/);
 assert.match(tools,/<StudentVocabularyButton\/>/);
 assert.match(tools,/<QuickNotebookButton showLabel=\{!actionsTarget\}\/>/);
 assert.match(css,/\.app-header-brand\{\s*grid-row:1\/3;grid-column:2;[^\n]*flex-direction:column!important/);
 assert.match(legacy,/\.mb-preview-vocabulary-button,\.mb-preview-notebook-button\)\{\s*box-sizing:border-box!important;display:inline-flex!important;[^}]*width:36px!important/);
 assert.match(video,/pp149-join-action\{background:#237a48/);
 assert.match(panel,/function VideoTooltipButton/);
 assert.match(panel,/data-pp-control-tooltip=\{label\}/);
 const hints=read('../src/ui/classroomTooltips.ts');
 assert.match(hints,/rect.left-width-gap/);
 assert.match(hints,/setAttribute\('role','tooltip'\)/);
 assert.match(hints,/removeAttribute\('title'\)/);
 assert.doesNotMatch(panel,/title=\{/);
 assert.match(video,/html\[data-theme="dark"\] \.pp149-panel\{\s*--pp-video-surface:var\(--pp-dark-surface/);
});

test('unified teacher wordmark cannot clip and presence precedes the material and finish actions',()=>{
 const preview=read('../src/builder/ExercisePreview.tsx'), css=read('../src/builder/preview-layout.css');
 assert.match(preview,/className="pp-classroom-live-actions">\{startLesson\}\{teacherPresence\}\{snapshotToolbar\}\{sharedIndicator\}/);
 assert.match(css,/\.app-header-brand\{\s*grid-row:1\/3;grid-column:2;[^}]*min-width:max-content!important;[^}]*overflow:visible!important/);
 assert.match(css,/\.app-header-brand \.text-2xl\{display:block!important;width:max-content!important;[^}]*overflow:visible!important/);
 assert.match(css,/button\.mb-snapshot-finish-button\{border-radius:8px!important/);
});

test('waiting artwork and call errors use dedicated dark palette rather than brightness filters',()=>{
 const panel=read('../src/live/video/LessonVideoPanel.tsx'), css=read('../src/live/video/lesson-video.css'), dark=read('../src/live/video/snail-headphones-dark.svg');
 assert.match(panel,/className="pp149-snail-dark" src=\{snailHeadphonesDark\}/);
 assert.match(dark,/#C5A9F2/);
 assert.doesNotMatch(css,/filter:brightness\(1.8\)/);
 assert.match(css,/html\[data-theme="dark"\] \.pp149-panel \.pp149-error\{background:var\(--pp-dark-surface-raised/);
});

test('student self-view is a direct local-only video control, not a camera action',()=>{
 const panel=read('../src/live/video/LessonVideoPanel.tsx');
 const toolbar=panel.slice(panel.indexOf('<div className="pp149-tools">'),panel.indexOf('{settingsOpen&&'));
 assert.match(toolbar,/role==='student'&&<VideoTooltipButton[^>]*className="pp149-self-toggle"[^>]*aria-label=\{selfHidden\?l\.show:l\.hide\}[^>]*onClick=\{\(\)=>hideSelf\(v=>!v\)\}[^>]*><Icon kind="eye" off=\{selfHidden\}/);
 assert.match(panel,/!selfHidden&&<div className="pp149-tile pp149-self">/);
 assert.match(panel,/role==='teacher'&&<button type="button" className="pp149-eye"/);
 assert.doesNotMatch(toolbar.match(/className="pp149-self-toggle"[^>]*>/)?.[0]||'',/toggle\('cam'\)|setLocalVideo|disconnect/);
});
