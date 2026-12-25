const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const enabled = process.env.PP_REVIEW_BROWSER === '1';

test('Homework review renders actual exercises and read-only answers', {skip: !enabled}, async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({...(process.env.PP_CHROMIUM_PATH?{executablePath:process.env.PP_CHROMIUM_PATH}:{channel:'chrome'}), headless: true});
  try {
    const html = read('index.html');
    const script = name => html.match(new RegExp('<script[^>]+src="(/legacy/[^"?]*'+name+'[^"?]*\\.js)'))[1];
    const studentScript = script('js/students');
    const classroomScript = script('classroom-assets/classroom');
    const app = read('legacy/js/app.js');
    const linkCode = app.slice(app.indexOf('function homeworkReviewIds('), app.indexOf('function resetTeacherLoginRoute('));
    const student = '11111111-1111-4111-8111-111111111111';
    const id = '22222222-2222-4222-8222-222222222222';
    const plan = {
      schemaVersion: 1, title: 'Review fixture', cefr: 'A1', age: '', duration: 5,
      framework: 'PPP', vocabulary: '', grammar: '', outcomes: '', objectives: [],
      stages: [{id:'s', name:'Homework', purpose:'', minutes:5, notes:'', reflection:false, homework:true}],
      blocks: [{id:'exercise', stage:'s', title:'Write about your evening', type:'gaps', choiceMode:'typed',
        instructions:'Give a short answer.', content:'In the evening I read __.', items:[{prompt:'books',expected:'books'}],
        objectives:[], role:'practice', scope:'homework', minutes:5}]
    };
    for (const theme of ["light", "dark"]) for (const [status, snapshot, answer, expected] of [
      ['assigned', plan, '', 'exercise'],
      ['in_progress', plan, 'comics', 'exercise'],
      ['submitted', plan, 'books', 'exercise'],
      ['assigned', {stages:[]}, '', 'empty'],
      ['assigned', {stages:plan.stages}, '', 'error']
    ]) {
      const page = await browser.newPage({viewport:{width:375,height:800}});
      try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('https://review.test/**', async route => {
          const url = new URL(route.request().url());
          if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:`<!doctype html><html data-theme="${theme}"><meta charset="utf-8"><link rel="stylesheet" href="/legacy/classroom-assets/classroom.css"><script src="${studentScript}"></script><script src="${classroomScript}"></script>`});
          return route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':'text/javascript',body:read(url.pathname.slice(1))});
        });
        await page.goto('https://review.test/?hwReview='+student+'.'+id);
        await page.evaluate(({student,id,status,snapshot,answer,theme}) => {
          const realMount = window.mountProfiProfitHomework;
          if (typeof realMount !== 'function') throw Error('Classroom bundle did not load');
          window.reviewMounts = 0;
          window.mountProfiProfitHomework = (...args) => {
            window.reviewMounts++;
            return realMount(...args);
          };
          Object.assign(window, {
            getTeacherTimezone:()=> 'Europe/Minsk', students:[{id:student}], headers:{}, supabaseClient:{}, getLanguage:()=> 'en',
            db: async endpoint => {
              await new Promise(resolve => setTimeout(resolve,300));
              if (!endpoint.includes('student_id=eq.'+student+'&id=eq.'+id)) throw Error('Wrong homework requested');
              if(!endpoint.includes('first_in_progress_at,submitted_at')) throw Error('Missing timestamps');
              return [{id,title:'Review fixture',status,updated_at:'2026-01-01T22:00:00Z',
                first_in_progress_at:status==='assigned'||(theme==='dark'&&status==='submitted')?null:'2026-01-01T15:02:00Z',
                submitted_at:status==='submitted'?'2026-01-01T15:06:00Z':null,material_snapshot:snapshot,answers:answer?{'exercise:answers':{0:answer}}:{}}];
            }
          });
        }, {student,id,status,snapshot,answer,theme});
        await page.addScriptTag({content:linkCode+'\nopenHomeworkLink();'});
        const dialog = page.locator('dialog');
        await dialog.getByText('Loading…',{exact:true}).waitFor();
        if (expected === 'exercise') {
          const exercise = dialog.locator('[data-preview-element="exercise"]');
          await exercise.getByText('Write about your evening', {exact:true}).waitFor();
          const stamps = await dialog.locator('.pp-homework-review-times time').allTextContents();
          assert.deepEqual(stamps, status==='assigned'?[]:status==='in_progress'?['In progress since 18:02']:
            theme==='dark'?['Submitted at 18:06']:['In progress since 18:02','Submitted at 18:06']);
          const field = exercise.locator('input,textarea,[contenteditable=true]').first();
          assert.equal(await field.inputValue(), answer);
          assert.equal(await page.evaluate(()=>window.reviewMounts),1);
          assert.equal(await dialog.getByText('Loading…',{exact:true}).isVisible(),false);
          assert.equal(await dialog.locator('.pp-homework-review-state').innerText(),
            {assigned:'Assigned',in_progress:'In progress',submitted:'Submitted'}[status]);
          assert.equal(await field.evaluate(node => Boolean(node.closest('[inert]'))), true);
          assert.equal(await dialog.getByRole('button',{name:'Mark as reviewed'}).isVisible(),status==='submitted');
        } else {
          await dialog.getByText(expected==='empty'?'This assignment has no exercises.':'Could not display homework. Refresh the page.',{exact:true}).waitFor();
          assert.equal(await dialog.locator('[data-preview-element]').count(),0);
          assert.equal(await page.evaluate(()=>window.reviewMounts),0);
        }
        assert.deepEqual(errors,[]);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
});
