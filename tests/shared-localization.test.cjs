const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('shared catalogs have parity and generated sources are current',()=>{
 execFileSync(process.execPath,['scripts/generate-localization.cjs','--check'],{cwd:root});
 const registry=JSON.parse(read('localization/locales.json'));
 assert.equal(registry.locales.pl.released,true,'Polish beta is selectable after schema migration');
 assert.equal(JSON.parse(read('localization/pl.json'))['navigation.materials'],'Materiały');
});
test('legacy navigation uses stable shared IDs and preserves RU/EN switching',()=>{
 const script=read('legacy/js/i18n.js');
 const anchor='  function translateForNode(value,node){';
 assert.ok(script.includes(anchor));
 const instrumented=script.replace(anchor,'  window.translatePilot=translateForNode;window.readShared=sharedMessage;\n'+anchor);
 const window={addEventListener(){},dispatchEvent(){}};
 const doc={addEventListener(){},querySelectorAll(){return []},documentElement:{},getElementById(){return null}};
 vm.runInNewContext(instrumented,{window,document:doc,localStorage:{getItem(){return 'ru'},setItem(){}},CustomEvent:class{}});
 const en=JSON.parse(read('localization/en.json')),ru=JSON.parse(read('localization/ru.json'));
 for(const name of ['dashboard','students','materials']){
  const id='navigation.'+name;
  const selector='[data-native-tab="'+name+'"],#nav-'+name;
  const nav={nodeType:1,closest(s){return s===selector?this:null}};
  const text={nodeType:3,parentElement:nav};
  for(const node of [nav,text]){
   let value=' '+ru[id]+' ';
   for(const locale of ['en','ru','pl','en','ru']){
    window.setLanguage(locale);
    value=window.translatePilot(value,node);
    assert.equal(value,' '+(locale==='pl'?JSON.parse(read('localization/pl.json')):locale==='en'?en:ru)[id]+' ');
    assert.equal(window.translatePilot(value,node),value);
   }
  }
  assert.equal(window.readShared(id,'unknown'),en[id]);
 }
 window.setLanguage('pl');
 assert.equal(window.getLanguage(),'pl','Polish is selectable');
 assert.equal(window.ppSharedMessage('navigation.materials'),'Materiały');
 assert.equal(window.readShared('navigation.materials','pl'),'Materiały');
});
test('React library and root selectors use the shared Materials key',()=>{
 const runtime=read('classroom-app/src/i18n.ts');
 assert.match(runtime,/import \{sharedMessages,type SharedMessageId\}/);
 assert.match(runtime,/sharedMessages\[language\]\[id\]/);
 for(const p of ['materials/MaterialsLibraryPreview.tsx','materials/FolderDialog.tsx','builder/MaterialBuilder.tsx']){
  const src=read('classroom-app/src/'+p);
  assert.ok(src.includes("t('navigation.materials')"),p);
  assert.doesNotMatch(src,/ui\(['"]Materials['"]\)/);
 }
});

test('settings/profile shared keys preserve RU/EN and leave nonlabels untouched',()=>{
 const script=read('legacy/js/i18n.js');
 const anchor='  function translateForNode(value,node){';
 const instrumented=script.replace(anchor,'  window.translateScoped=translateForNode;window.translateSharedSettings=translateSharedSettings;\n'+anchor);
 const window={addEventListener(){},dispatchEvent(){}};
 const doc={addEventListener(){},querySelectorAll(){return []},documentElement:{},getElementById(){return null}};
 vm.runInNewContext(instrumented,{window,document:doc,localStorage:{getItem(){return 'ru'},setItem(){}},CustomEvent:class{}});
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 for(const id of Object.keys(catalogs.en).filter(k=>k.startsWith('settings.')||k.startsWith('profile.'))){
  const profile=id.startsWith('profile.');
  const selector=profile?'#profile-menu':'#tab-settings';
  const node={nodeType:1,closest:s=>s===selector?{}:null};
  let text=' '+catalogs.ru[id]+' ';
  for(const locale of ['en','ru','pl','en','ru']){
   window.setLanguage(locale);
   text=window.translateScoped(text,node);
   assert.equal(text,' '+catalogs[locale][id]+' ',id);
   assert.equal(window.translateScoped(text,node),text);
  }
  assert.equal(window.translateSharedSettings(catalogs.en[id],profile,'pl'),catalogs.pl[id],id);
 }
 for(const value of ['PLN','BYN','Europe/Warsaw','@my_name','https://t.me/example','My private note','Anna Kowalska']){
  assert.equal(window.translateSharedSettings(value,false,'pl'),value);
 }
 assert.equal(window.translateSharedSettings('Settings',true,'pl'),'Ustawienia');
});

test('dashboard/calendar shared keys and status labels retain canonical codes',()=>{
 const script=read('legacy/js/i18n.js');
 const anchor='  function translateForNode(value,node){';
 const instrumented=script.replace(anchor,'  window.dashboardKey=translateDashboardKey;window.dashboardNode=translateForNode;\n'+anchor);
 const window={addEventListener(){},dispatchEvent(){}};
 const doc={addEventListener(){},querySelectorAll(){return []},documentElement:{},getElementById(){return null}};
 const statusLabels={pending:'',conducted:'',rescheduled:'',cancelled_charge:'',cancelled_free:''};
 vm.runInNewContext(instrumented,{window,document:doc,statusLabels,localStorage:{getItem(){return 'ru'},setItem(){}},CustomEvent:class{}});
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 const ids={pending:'pending',conducted:'conducted',rescheduled:'rescheduled',cancelled_charge:'cancelledCharge',cancelled_free:'cancelledFree'};
 for(const locale of ['en','ru','pl','en','ru']){
  window.setLanguage(locale);
  for(const [code,id] of Object.entries(ids))assert.equal(statusLabels[code],catalogs[locale]['lessonStatus.'+id]);
  for(const id of Object.keys(catalogs.en).filter(k=>/^(dashboard|calendar)\./.test(k))){
   assert.equal(window.ppSharedMessage(id),catalogs[locale][id],id);
   assert.equal(window.dashboardKey('old copy',id,'pl'),catalogs.pl[id],id);
  }
  const element={closest:s=>s==='#tab-dashboard,#tab-calendar'?{}:null,getAttribute:s=>s==='data-dashboard-message'?'calendar.today':null};
  assert.equal(window.dashboardNode('Сегодня',{nodeType:3,parentElement:element}),catalogs[locale]['calendar.today']);
 }
 assert.equal(window.dashboardKey('Student note','missing','pl'),'Student note');
 assert.equal(window.ppSharedMessage('missing'),undefined);
 assert.deepEqual(Object.keys(statusLabels),Object.keys(ids));
 assert.match(read('legacy/js/app.js'),/ppSharedMessage\?\.\('dashboard\.activeStudents'\)/);
 assert.match(read('legacy/js/calendar.js'),/ppSharedMessage\?\.\('calendar\.inProgress'\)/);
});

test('student and payment system messages use shared IDs without changing stored codes',()=>{
 const script=read('legacy/js/i18n.js');
 const anchor='  function translateForNode(value,node){';
 const instrumented=script.replace(anchor,'  window.studentKey=translateStudentKey;window.studentNode=translateForNode;\n'+anchor);
 const window={addEventListener(){},dispatchEvent(){}};
 const doc={addEventListener(){},querySelectorAll(){return []},documentElement:{},getElementById(){return null}};
 vm.runInNewContext(instrumented,{window,document:doc,localStorage:{getItem(){return 'ru'},setItem(){}},CustomEvent:class{}});
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 const paymentSource=read('legacy/js/payment-creation.js');
 for(const locale of ['en','ru','pl','en','ru']){
  window.setLanguage(locale);
  for(const id of Object.keys(catalogs.en).filter(k=>k.startsWith('students.'))){
   assert.equal(window.studentKey('old copy',id),catalogs[locale][id],id);
   assert.equal(window.studentKey('old copy',id,'pl'),catalogs.pl[id],id);
  }
  for(const id of Object.keys(catalogs.en).filter(k=>k.startsWith('payments.'))){
   assert.equal(window.ppSharedMessage(id),catalogs[locale][id],id);
   assert.ok(paymentSource.includes("paymentMessage('"+id+"'"),id);
  }
  const element={closest:s=>s==='#tab-students'?{}:null,getAttribute:s=>s==='data-student-message'?'students.balance':null};
  assert.equal(window.studentNode('Balance',{nodeType:3,parentElement:element}),catalogs[locale]['students.balance']);
  const homework={closest:s=>s==='#student-modal'?{}:null,getAttribute:s=>s==='data-student-message'?'students.notifyHomeworkAssigned':null};
  assert.equal(window.studentNode('Сообщать о назначении домашнего задания',{nodeType:3,parentElement:homework}),catalogs[locale]['students.notifyHomeworkAssigned']);
  const progress={...element,getAttribute:s=>s==='data-student-message'?'diagnostic.progress':null};
  assert.equal(window.studentNode('Learning progress',{nodeType:3,parentElement:progress}),catalogs[locale]['diagnostic.progress']);
  const link={closest:s=>s==='#tab-students'?{}:null,getAttribute:s=>s==='data-student-message'?'students.portalLink':s==='data-student-label'?'students.copyPortalLink':null};
  assert.equal(window.studentNode('Student link',{nodeType:3,parentElement:link}),catalogs[locale]['students.portalLink']);
  assert.equal(window.studentNode('Copy student cabinet link',{...link,nodeType:1}),catalogs[locale]['students.copyPortalLink']);
 }
 assert.equal(window.studentKey('Private student name','unknown','pl'),'Private student name');
 assert.match(paymentSource,/pp-payment-operation:v2:/);
 assert.match(paymentSource,/reconcile_payment_operation/);
});

test('materials and builder system controls use shared message IDs, not authored content',()=>{
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 const expected={
  "classroom-app/src/materials/LibraryTree.tsx": ["materials.hideFolders","materials.showFolders","materials.folderTree"],
  "classroom-app/src/materials/LibraryTools.tsx": ["materials.libraryActions","materials.search","materials.searchPlaceholder","materials.options","materials.trashContents"],
  "classroom-app/src/materials/MaterialsLibraryPreview.tsx": [
    "materials.leaveLesson",
    "materials.changeMaterial",
    "materials.connected",
    "materials.backBuilder",
    "materials.breadcrumbs",
    "materials.vocabularySets",
    "materials.library",
    "materials.newMaterial",
    "materials.newFolder",
    "materials.renameFolder",
    "common.move",
    "materials.cardView",
    "materials.listView",
    "materials.sort",
    "materials.updatedDesc",
    "materials.byTitle",
    "materials.name",
    "materials.updated",
    "materials.status",
    "materials.cefrLevel",
    "materials.actionsFor",
    "trash.move"
  ],
  "classroom-app/src/materials/FolderDialog.tsx": [
    "calendar.close",
    "materials.destinationFolder",
    "common.title",
    "common.cancel"
  ],
  "classroom-app/src/builder/LessonImportMenu.tsx": [
    "builder.draft",
    "builder.ready",
    "materials.status",
    "exchange.import",
    "exchange.replaceLesson",
    "importAI.exercises"
  ],
  "classroom-app/src/builder/MaterialBuilder.tsx": [
    "builder.couldNotSave",
    "settings.title",
    "materials.breadcrumbs",
    "builder.title",
    "builder.materialTitle",
    "builder.lesson",
    "calendar.minutes",
    "builder.preview",
    "builder.recovered",
    "builder.retrySave",
    "builder.downloadRecovery",
    "builder.reloadConfirm",
    "builder.reloadDraft",
    "builder.empty",
    "builder.addSection",
    "payments.saving",
    "calendar.close",
    "builder.customSection",
    "builder.lessonStage",
    "builder.sectionName",
    "builder.enterSectionName",
    "common.title",
    "builder.destinationSection",
    "builder.deleteExerciseConfirm",
    "common.cancel",
    "common.delete"
  ]
};
 for(const [file,ids] of Object.entries(expected)){
  const src=read(file);
  for(const id of ids){
   assert.ok(src.includes("t('"+id+"')"),file+': '+id);
   for(const locale of ['ru','en','pl'])assert.ok(catalogs[locale][id],locale+': '+id);
  }
 }
 const builder=read('classroom-app/src/builder/MaterialBuilder.tsx');
 assert.ok(builder.includes("addSection(current,ui('New section'))"),'default authored section title remains unchanged');
 assert.ok(builder.includes("ui('copy')"),'copy title behavior remains unchanged');
 assert.match(builder,/value=\{plan\.title\}/);
 assert.equal(catalogs.en['builder.deleteExerciseConfirm'],'Delete this exercise from the draft? Published versions and student answers will not change.');
 assert.equal(catalogs.ru['builder.deleteExerciseConfirm'],'Удалить это упражнение из черновика? Опубликованные версии и ответы учеников не изменятся.');
});

test('live workspace and preview toolbar use typed shared system labels',()=>{
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 const expected={
  "classroom-app/src/live/LiveWorkspace.tsx": [
    "live.loadingLessons",
    "live.sessions",
    "live.sessionDescription",
    "live.student",
    "live.chooseStudent",
    "live.startDemoSession",
    "live.lesson",
    "live.noSessions",
    "live.backSessions",
    "live.followTeacher",
    "live.bringStudent",
    "live.followMe",
    "live.pointer",
    "live.stop",
    "live.start",
    "settings.timer",
    "live.takeEditingControl",
    "live.editingControlHint",
    "live.takeControl",
    "live.unsavedNotes",
    "live.recoverNotes",
    "live.keepServerNotes",
    "live.teacherOpened",
    "live.noExercises",
    "live.exercise",
    "live.loadingLesson",
    "live.resizeNotes",
    "live.lessonStages",
    "live.lessonPlan",
    "live.emptyStage",
    "lessonStatus.conducted",
    "live.exercises",
    "live.exerciseActions",
    "live.focusExercise",
    "live.notes",
    "format.bold",
    "format.italic",
    "format.bullets",
    "live.sharedNotes",
    "live.pronunciationCard",
    "live.closePronunciation",
    "live.showIpa",
    "live.addPronunciationNotes",
    "live.ipaTranscription",
    "live.accent",
    "live.unspecifiedAccent",
    "live.dictionaryVariants",
    "live.chooseVariant",
    "live.teacherComment",
    "live.checkingPronunciation"
  ],
  "classroom-app/src/builder/PreviewWorkspaceTools.tsx": [
    "live.pronounce",
    "live.sendToNotes",
    "format.highlight",
    "settings.timer",
    "live.followRequiresSession",
    "live.bringHere",
    "live.fillers",
    "common.reset",
    "builder.back",
    "live.notes",
    "live.closeNotes",
    "format.toolbar",
    "format.bold",
    "format.underline",
    "format.bulletedList"
  ]
};
 for(const [file,ids] of Object.entries(expected)){
  const src=read(file);
  for(const id of ids){
   assert.ok(src.includes("t('"+id+"')"),file+': '+id);
   for(const locale of ['ru','en','pl'])assert.ok(catalogs[locale][id],locale+': '+id);
  }
 }
 assert.equal(catalogs.en['live.takeEditingControl'],'Take editing control');
 assert.equal(catalogs.ru['live.keepServerNotes'],'Оставить версию с сервера');
 const workspace=read('classroom-app/src/live/LiveWorkspace.tsx');
 assert.ok(workspace.includes('card.word'));
 assert.ok(workspace.includes('card.comment'));
 assert.ok(workspace.includes("p_title:'My evening'"));
});

test('student notebook, vocabulary and homework messages use shared IDs',()=>{
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 const expected={
  "classroom-app/src/builder/StudentNotebook.tsx": {
    "ids": [
      "notebook.closeSelection",
      "notebook.copyUnavailable",
      "common.saved",
      "common.unsavedChanges",
      "payments.saving",
      "notebook.saveFailed",
      "notebook.conflict",
      "portal.notebook",
      "common.search",
      "guide.closeLabel",
      "common.loading",
      "notebook.loadFailed",
      "common.retry",
      "notebook.keepBothHint",
      "notebook.viewSaved",
      "notebook.entryDeleted",
      "notebook.replaceConfirm",
      "notebook.saveMine",
      "notebook.discardConfirm",
      "notebook.useSaved",
      "notebook.searchHint",
      "common.clearSearch",
      "notebook.noMatching",
      "notebook.empty",
      "calendar.today",
      "common.done",
      "common.edit",
      "common.copied",
      "common.copy",
      "common.delete",
      "notebook.deleteConfirm",
      "notebook.todayEntry",
      "notebook.newEntry"
    ],
    "count": 45
  },
  "classroom-app/src/builder/StudentVocabulary.tsx": {
    "ids": [
      "vocabulary.loadFailed",
      "vocabulary.bulkFormat",
      "vocabulary.duplicates",
      "vocabulary.saveUnconfirmed",
      "vocabulary.applyBulkFirst",
      "common.closeUnsaved",
      "common.notFound",
      "portal.vocabulary",
      "common.unsavedChanges",
      "common.saved",
      "common.working",
      "common.unsaved",
      "common.savedCheck",
      "guide.closeLabel",
      "vocabulary.bulk",
      "vocabulary.addWord",
      "common.add",
      "settings.save",
      "common.search",
      "vocabulary.sort",
      "students.newest",
      "students.oldest",
      "common.loading",
      "common.retry",
      "vocabulary.selectVisible",
      "vocabulary.deselectVisible",
      "vocabulary.word",
      "vocabulary.pronunciation",
      "vocabulary.translation",
      "vocabulary.empty",
      "vocabulary.incompletePracticeTitle",
      "vocabulary.skipMissingTranslations",
      "vocabulary.noTranslatedWords",
      "vocabulary.startEligiblePractice",
      "common.cancel",
      "vocabulary.practice",
      "vocabulary.addTranslationHint",
      "vocabulary.findPronunciation",
      "vocabulary.findPronunciationFor",
      "vocabulary.addTranslation",
      "vocabulary.deleteWord",
      "vocabulary.bulkHint"
    ],
    "count": 45
  },
  "legacy/js/app.js": {
    "ids": [
      "students.homework",
      "guide.closeLabel",
      "common.loading",
      "homework.assigned",
      "homework.inProgress",
      "homework.submitted",
      "homework.reviewed",
      "homework.returned",
      "homework.due",
      "homework.open",
      "homework.unavailable",
      "homework.empty",
      "homework.loadFailed",
      "portal.back",
      "homework.submit",
      "payments.saving",
      "common.saved",
      "homework.notSaved",
      "homework.submitConfirm",
      "homework.submittedCheck",
      "homework.submitSuccess",
      "homework.readOnly",
      "homework.feedback",
      "homework.expandFeedback",
      "homework.collapseFeedback",
      "homework.classroomUnavailable",
      "portal.notebook",
      "portal.vocabulary",
      "portal.notebookUnavailable",
      "portal.vocabularyUnavailable",
      "portal.checkingAvailability",
      "portal.joinLesson"
    ],
    "count": 42
  }
};
 for(const [file,entry] of Object.entries(expected)){
  const src=read(file);
  for(const id of entry.ids){
   assert.ok(src.includes((file.endsWith('.tsx')?"t('":"ppSharedMessage?.('")+id+"')"),file+': '+id);
   for(const locale of ['ru','en','pl'])assert.ok(catalogs[locale][id],locale+': '+id);
  }
 }
 const app=read('legacy/js/app.js');
 assert.match(app,/ppStudentRpc\('save_public_student_homework'/);
 assert.match(app,/\['submitted','reviewed'\]\.includes\(assignment\.status\)/);
 assert.equal(catalogs.en['homework.submitConfirm'],'Submit this homework? You cannot edit it after submission.');
 assert.equal(catalogs.ru['homework.submitConfirm'],'Сдать работу? После сдачи редактирование будет недоступно.');
});

test('exercise controls use shared typed system IDs',()=>{
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 const expected={
  "classroom-app/src/builder/ExerciseEditor.tsx": {
    "count": 23,
    "ids": [
      "exercise.showTogether",
      "exercise.editor",
      "exercise.title",
      "exercise.changeTypeConfirm",
      "exercise.addTeacherNote",
      "exercise.teacherNote",
      "exercise.teacherOnly",
      "exercise.removeTeacherNote",
      "exercise.content",
      "exercise.items",
      "exercise.existingGaps",
      "exercise.prompt",
      "exercise.correctAnswer",
      "exercise.optionsPerLine",
      "exercise.legacyBank",
      "exercise.deleteItem",
      "exercise.deleteItemConfirm",
      "exercise.addItem"
    ]
  },
  "classroom-app/src/builder/MultipleChoiceExercise.tsx": {
    "count": 22,
    "ids": [
      "choice.deleteAnswerConfirm",
      "choice.question",
      "choice.enterQuestion",
      "choice.deleteQuestion",
      "choice.deleteQuestionConfirm",
      "choice.correctOption",
      "choice.answerOption",
      "choice.deleteOption",
      "choice.addAnswer",
      "choice.addQuestion",
      "choice.authorHint",
      "choice.multipleChoice",
      "choice.selectAllCorrect",
      "exercise.notFilled",
      "choice.incomplete",
      "exercise.check",
      "exercise.correctCount"
    ]
  },
  "classroom-app/src/builder/TrueFalseExercise.tsx": {
    "count": 13,
    "ids": [
      "trueFalse.statement",
      "trueFalse.enterStatement",
      "exercise.correctAnswer",
      "trueFalse.deleteStatement",
      "trueFalse.deleteConfirm",
      "trueFalse.addStatement",
      "trueFalse.authorHint",
      "trueFalse.title",
      "trueFalse.answerFor",
      "exercise.notChecked",
      "trueFalse.incomplete",
      "exercise.check",
      "exercise.correctCount"
    ]
  },
  "classroom-app/src/builder/MatchingExercise.tsx": {
    "count": 14,
    "ids": [
      "matching.wordOrPhrase",
      "matching.translationOrMatch",
      "matching.leftText",
      "matching.rightText",
      "matching.deletePair",
      "matching.deleteConfirm",
      "matching.addPair",
      "matching.authorHint",
      "matching.title",
      "matching.incomplete",
      "exercise.check",
      "exercise.correctCount"
    ]
  },
  "classroom-app/src/builder/ColumnsExercise.tsx": {
    "count": 30,
    "ids": [
      "columns.column",
      "columns.name",
      "columns.deleteColumn",
      "columns.deleteConfirm",
      "vocabulary.word",
      "columns.enterWord",
      "vocabulary.deleteWord",
      "columns.deleteWordConfirm",
      "vocabulary.addWord",
      "columns.addColumn",
      "columns.itemsPerLine",
      "columns.dragHint",
      "columns.wordBank",
      "columns.allPlaced",
      "columns.returnToBank",
      "columns.placeInColumn",
      "common.reset",
      "exercise.check",
      "exercise.correctCount"
    ]
  },
  "classroom-app/src/builder/ImageLabelingExercise.tsx": {
    "count": 16,
    "ids": [
      "imageLabels.width",
      "imageLabels.zoneShape",
      "imageLabels.rectangle",
      "imageLabels.oval",
      "imageLabels.drawHint",
      "imageLabels.correctLabel",
      "common.remove",
      "imageLabels.addZone",
      "common.reset",
      "exercise.correctCount",
      "exercise.check"
    ]
  },
  "classroom-app/src/builder/InlineChoiceExercise.tsx": {
    "count": 19,
    "ids": [
      "inlineChoice.edit",
      "inlineChoice.minimum",
      "inlineChoice.selectHint",
      "inlineChoice.exerciseText",
      "inlineChoice.addChoices",
      "inlineChoice.removeChoices",
      "inlineChoice.options",
      "choice.correctOption",
      "inlineChoice.option",
      "choice.deleteOption",
      "inlineChoice.addOption",
      "inlineChoice.save",
      "inlineChoice.choose",
      "exercise.check",
      "exercise.correctCount"
    ]
  }
};
 for(const [file,entry] of Object.entries(expected)){
  const src=read(file);
  for(const id of entry.ids){
   assert.ok(src.includes("t('"+id+"')"),file+': '+id);
   for(const locale of ['ru','en','pl'])assert.ok(catalogs[locale][id],locale+': '+id);
  }
 }
 assert.equal(catalogs.en['exercise.changeTypeConfirm'],'Change exercise type? Text, formatting and existing answers will be kept. Review the exercise after changing its type.');
 assert.equal(catalogs.en['exercise.correctCount'],'correct');
});

test('remaining builder and bulk controls use shared typed system IDs',()=>{
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 const expected={
  "classroom-app/src/builder/OrderingExercise.tsx": {
    "count": 5,
    "ids": [
      "ordering.dragHint",
      "common.reset",
      "exercise.check",
      "exercise.correct",
      "exercise.tryAgain"
    ]
  },
  "classroom-app/src/builder/TypedGapExercise.tsx": {
    "count": 3,
    "ids": [
      "gaps.answerSpace",
      "exercise.check",
      "exercise.correctCount"
    ]
  },
  "classroom-app/src/builder/ExerciseTypeSelect.tsx": {
    "count": 3,
    "ids": [
      "exercise.type"
    ]
  },
  "classroom-app/src/builder/MaterialSettings.tsx": {
    "count": 22,
    "ids": [
      "materialSettings.removeTag",
      "materialSettings.addTag",
      "materialSettings.tagHint",
      "materialSettings.notesReadFailed",
      "materialSettings.title",
      "materialSettings.details",
      "materials.cefrLevel",
      "materialSettings.notSpecified",
      "materialSettings.ageGroup",
      "materialSettings.duration",
      "materialSettings.topicsTags",
      "materialSettings.grammarTags",
      "materialSettings.vocabularyTags",
      "materialSettings.topicTags",
      "materialSettings.teacherNotes",
      "materialSettings.privateNotesHint"
    ]
  },
  "classroom-app/src/builder/MaterialStructure.tsx": {
    "count": 21,
    "ids": [
      "structure.hidden",
      "live.exerciseActions",
      "structure.visibilityVisible",
      "structure.visibilityHidden",
      "structure.visibilityReserve",
      "structure.assignSection",
      "structure.copyTo",
      "structure.moveTo",
      "common.delete",
      "structure.title",
      "structure.untitled",
      "structure.created",
      "structure.sectionActions",
      "structure.rename",
      "structure.assignHomework",
      "structure.addExercise",
      "structure.unassigned",
      "structure.moveDown",
      "builder.addSection"
    ]
  },
  "classroom-app/src/builder/SectionOverview.tsx": {
    "count": 2,
    "ids": [
      "structure.addExercise"
    ]
  },
  "classroom-app/src/builder/TypedGapBulkEditor.tsx": {
    "count": 17,
    "ids": [
      "bulk.ambiguous",
      "bulk.unclosed",
      "bulk.emptyAnswer",
      "bulk.multiline",
      "bulk.rawGap",
      "vocabulary.manual",
      "vocabulary.bulk",
      "bulk.edit",
      "bulk.gapHint",
      "inlineChoice.exerciseText",
      "bulk.gapsFound",
      "bulk.line",
      "bulk.missingPlaceholders",
      "bulk.markerSafety",
      "builder.preview",
      "common.cancel"
    ]
  },
  "classroom-app/src/builder/InlineChoiceBulkDialog.tsx": {
    "count": 25,
    "ids": [
      "bulk.exampleCopied",
      "bulk.copyManual",
      "bulk.format",
      "bulk.choiceHint",
      "bulk.choiceMarkdown",
      "bulk.copyExample",
      "bulk.replaceChoiceConfirm",
      "bulk.invalidSyntax",
      "bulk.closeBrackets",
      "bulk.minimumOptions",
      "bulk.fillOptions",
      "bulk.markCorrect",
      "bulk.oneCorrect",
      "bulk.line",
      "bulk.item",
      "bulk.edit",
      "inlineChoice.exerciseText",
      "bulk.choicesFound",
      "bulk.markerSafety",
      "bulk.choiceFormatUnsafe",
      "builder.preview",
      "common.cancel",
      "bulk.replaceText",
      "common.apply"
    ]
  },
  "classroom-app/src/builder/BulkSwitchNotice.tsx": {
  "count": 6,
  "ids": [
    "bulk.switch.format",
    "bulk.switch.syntax",
    "bulk.switch.formatPreview",
    "bulk.switch.assets",
    "bulk.switch.assetsPreview",
    "bulk.switch.syntaxPreview"
  ]
}
};
 for(const [file,entry] of Object.entries(expected)){
  const src=read(file);
  for(const id of entry.ids){
   assert.ok(src.includes("t('"+id+"')"),file+': '+id);
   for(const locale of ['ru','en','pl'])assert.ok(catalogs[locale][id],locale+': '+id);
  }
 }
 assert.equal(catalogs.en['bulk.markerSafety'],'Formatting must not hide, split or add answer fields. Check your markers.');
 assert.ok(read('classroom-app/src/builder/TypedGapBulkEditor.tsx').includes('I would prefer an **aisle seat**'));
});

test('all offered exercise types use shared locale labels, including screenshot regressions',()=>{
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 const mapping={
  "Free Board": "board.title",
  "Bingo": "games.bingo",
  "Spot the difference": "imageLabels.spot",
  "Word Puzzle": "puzzle.lesson",
  "Game": "exerciseType.game",
  "Vocabulary List": "exerciseType.vocabulary",
  "Inline Choice": "exerciseType.inlineChoice",
  "Sort into Columns": "exerciseType.columns",
  "Build a Sentence": "exerciseType.sentence",
  "Type in gaps": "exerciseType.typedGap",
  "Build a Word": "exerciseType.letters",
  "Media / YouTube": "exerciseType.video",
  "Image / Gallery": "exerciseType.gallery",
  "Image Gap Fill": "exerciseType.imageGap",
  "Image Labeling": "exerciseType.imageLabeling",
  "Text / Reading": "exerciseType.text",
  "Drag into gaps": "exerciseType.gapFill",
  "Ordering": "exerciseType.ordering",
  "Speaking / Discussion": "exerciseType.discussion",
  "Writing": "exerciseType.writing",
  "Add media": "exerciseType.addMedia",
  "Drag & Drop · legacy": "exerciseType.legacyDrag",
  "Dropdown · legacy": "exerciseType.legacyDropdown",
  "Matching": "matching.title",
  "Multiple Choice": "choice.multipleChoice",
  "True / False": "trueFalse.title",
  "Exercise type": "exercise.type"
};
 const builder=read('classroom-app/src/builder/MaterialBuilder.tsx');
 const offered=[...builder.matchAll(/\{type:'[^']+',label:'([^']+)'\}/g)].map(m=>m[1]);
 assert.ok(offered.length>=16);
 for(const label of offered)assert.ok(mapping[label],'missing '+label);
 for(const [label,id] of Object.entries(mapping)){
  // Internal media recommendation key is retained for compatibility; the visible label includes audio.
  assert.equal(catalogs.en[id],({'exerciseType.video':'Audio / Video','exerciseType.imageGap':'Image Labeling — Type','exerciseType.imageLabeling':'Image Labeling — Drag'})[id]??label);
  for(const locale of ['ru','pl'])assert.ok(catalogs[locale][id],locale+': '+label);
 }
 assert.equal(catalogs.ru['exerciseType.gapFill'],'Перетащить в пропуски');
 assert.equal(catalogs.pl['exerciseType.gapFill'],'Przeciągnij do luk');
 assert.equal(catalogs.ru['exerciseType.typedGap'],'Заполнить пропуски');
 assert.equal(catalogs.pl['exerciseType.typedGap'],'Uzupełnij luki');
 assert.equal(catalogs.ru['exerciseType.inlineChoice'],'Выбор в тексте');
 assert.equal(catalogs.ru['exerciseType.video'],'Аудио / Видео');
 assert.equal(catalogs.en['exerciseType.video'],'Audio / Video');
 assert.equal(catalogs.pl['exerciseType.video'],'Audio / Wideo');
 assert.equal(catalogs.ru['exerciseType.imageGap'],'Подписать картинку');
 assert.equal(catalogs.ru['exerciseType.imageLabeling'],'Перетащить на картинку');
 assert.equal(catalogs.pl['exerciseType.imageGap'],'Podpisz obrazek');
 assert.equal(catalogs.pl['exerciseType.imageLabeling'],'Przeciągnij na obrazek');
 for(const c of Object.values(catalogs)){assert.ok(c['exerciseType.imageGapDescription']);assert.ok(c['exerciseType.imageLabelingDescription']);}
 const picker=read('classroom-app/src/builder/GuidedExercisePicker.tsx');
 assert.ok(picker.includes('localizedExerciseType(o.label)'));
 assert.ok(picker.includes('localizedExerciseType(current.label)'));
 assert.ok(read('classroom-app/src/builder/MaterialStructure.tsx').includes('b.title.trim()||localizedExerciseType(exerciseLabel(b))'));
});

test('media, formatting and filler controls use typed shared system labels',()=>{
 const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
 const expected={
  "classroom-app/src/builder/RichTextField.tsx": {
    "count": 17,
    "ids": [
      "format.paragraph",
      "format.heading",
      "format.toolbar",
      "format.paragraphStyle",
      "format.strikethrough",
      "format.textColor",
      "format.highlight",
      "format.bulletedList",
      "format.numberedList",
      "format.insertLink",
      "format.linkUrl",
      "format.clear"
    ]
  },
  "classroom-app/src/builder/MediaExercise.tsx": {
    "count": 35,
    "ids": [
      "media.accessError",
      "common.retry",
      "media.sync",
      "media.loading",
      "media.playYoutube",
      "media.fileLimit",
      "media.linkHint",
      "exerciseType.addMedia",
      "media.selectType",
      "media.typeMismatch",
      "media.uploadFile",
      "guide.disconnect.or",
      "media.link",
      "common.add",
      "media.caption",
      "media.optionalCaption",
      "media.removeConfirm",
      "media.remove",
      "media.youtubeCaption",
      "guide.closeLabel",
      "media.chooseFiles",
      "media.uploading",
      "media.audio",
      "media.audioLimit",
      "media.video",
      "media.videoLimit",
      "media.recommendation"
    ]
  },
  "classroom-app/src/builder/GalleryExercise.tsx": {
    "count": 15,
    "ids": [
      "gallery.image",
      "gallery.firstImage",
      "gallery.previous",
      "gallery.next",
      "imageLabels.width",
      "gallery.limit",
      "gallery.addImages",
      "gallery.description",
      "gallery.removeConfirm",
      "gallery.remove",
      "gallery.storageHint",
      "guide.closeLabel",
      "gallery.chooseFiles",
      "gallery.saving"
    ]
  },
  "classroom-app/src/builder/FillersPanel.tsx": {
    "count": 15,
    "ids": [
      "games.diceChallenge",
      "games.wouldRather",
      "games.randomQuestion",
      "live.fillers",
      "games.choose",
      "games.new",
      "settings.title",
      "games.rules",
      "games.back",
      "games.wouldRatherPrompt",
      "guide.disconnect.or",
      "games.explainChoice",
      "games.answerEnglish",
      "games.rollAgain",
      "games.another"
    ]
  },
  "classroom-app/src/builder/LettersExercise.tsx": {
    "count": 9,
    "ids": [
      "letters.shuffleHint",
      "letters.word",
      "columns.enterWord",
      "letters.hint",
      "vocabulary.deleteWord",
      "columns.deleteWordConfirm",
      "vocabulary.addWord",
      "letters.rowHint"
    ]
  },
  "classroom-app/src/builder/SentenceExercise.tsx": {
    "count": 26,
    "ids": [
      "sentence.authorHint",
      "sentence.drag",
      "sentence.delete",
      "sentence.deleteConfirm",
      "sentence.text",
      "sentence.enter",
      "sentence.dragTile",
      "sentence.tileText",
      "sentence.deleteTile",
      "sentence.deleteTileConfirm",
      "sentence.joinTile",
      "sentence.splitTile",
      "sentence.addTile",
      "sentence.add",
      "exercise.notFilled",
      "exercise.correct",
      "exercise.tryAgain",
      "columns.wordBank",
      "sentence.allPlaced",
      "sentence.position",
      "exercise.check",
      "exercise.correctCount"
    ]
  },
  "classroom-app/src/builder/ExerciseResetButton.tsx": {
    "count": 1,
    "ids": [
      "common.reset"
    ]
  }
};
 for(const [file,entry] of Object.entries(expected)){
  const src=read(file);
  for(const id of entry.ids){
   assert.ok(src.includes("t('"+id+"')"),file+': '+id);
   for(const locale of ['ru','en','pl'])assert.ok(catalogs[locale][id],locale+': '+id);
  }
 }
 assert.equal(catalogs.en['media.fileLimit'],'Add up to 20 media files.');
 assert.equal(catalogs.en['gallery.limit'],'A gallery can contain up to 30 images.');
});
test('Classroom follow states and timer use complete localized messages',()=>{
 const tools=read('classroom-app/src/builder/PreviewWorkspaceTools.tsx');
 assert.match(tools,/followEnabled\?t\('live.studentFollowsExercise'\):t\('live.followMe'\)/);
 assert.doesNotMatch(tools,/Student follows your exercise|ui\(running\?/);
 for(const locale of ['ru','en','pl']){
  const catalog=JSON.parse(read('localization/'+locale+'.json'));
  for(const key of ['followMe','studentFollowsExercise','followRequiresSession','bringHerePrompt','pauseTimer','start','scheduledTime','lessonDuration']){
   const message=catalog['live.'+key];
   assert.ok(message);
   assert.ok(tools.includes("t('live."+key+"')"));
   if(locale==='ru')assert.doesNotMatch(message.replace('{minutes}','60'),/[a-z]/i);
   else assert.doesNotMatch(message,/[а-яё]/i);
  }
 }
});
