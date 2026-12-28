const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const fixture=pathToFileURL(path.resolve(__dirname,'staging/student-action-card.html'));

test('student card starts with Homework and exposes payment and latest conducted lesson report', {skip:!process.env.CHROME_BIN}, async()=>{
  const {chromium}=require('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--allow-file-access-from-files']});
  try {
    for(const width of [390,1280]){
      const page=await browser.newPage({viewport:{width,height:800}});
      page.setDefaultTimeout(4000);
      const u=new URL(process.env.PP_STUDENT_CARD_URL||fixture.href);u.searchParams.set('hidden','1');
      await page.goto(u.href);
      assert.deepEqual(await page.evaluate(()=>window.previewHomeworkCalls),[]);
      await page.evaluate(()=>{window.setLanguage('en');openPreviewStudents()});
      const detail=page.locator('#native-student-detail');
      const tabs=detail.locator('.native-detail-tabs');
      assert.match(await tabs.locator('.is-active').innerText(),/Homework/);
      assert.doesNotMatch(await tabs.innerText(),/Overview/);
      await detail.getByText('Practise your introduction').waitFor();
      await detail.getByText('Submitted',{exact:true}).waitFor();
      async function assertDividers(list){
        const {border,first,last,separation}=await list.evaluate(el=>{
          const x=el.querySelector(':scope > :not(.student-lesson-columns)'),y=x?.nextElementSibling;
          return {border:getComputedStyle(el).borderTopWidth,first:getComputedStyle(x).borderBottomWidth,last:getComputedStyle(el.lastElementChild).borderBottomWidth,
            separation:y.getBoundingClientRect().top-x.getBoundingClientRect().bottom};
        });
        assert.deepEqual({border,first,last,separation},{border:'1px',first:'1px',last:'0px',separation:0});
      }
      await assertDividers(page.locator('#students-list'));
      assert.ok(await page.locator('#students-list > .native-student-row').evaluateAll(rows=>
        rows.length>0&&rows.every(row=>row.offsetHeight===44&&row.firstElementChild.offsetHeight>=43)));
      await assertDividers(detail.locator('#native-homework-panel .native-divided-list'));
      if(width===1280)assert.equal(await detail.locator('.pp-homework-list-row').first().evaluate(row=>row.offsetHeight),44);
      const more=detail.locator('[data-manage="demo-hw-1"]');
      const manageInside=await more.evaluate(b=>{
        const row=b.closest('.pp-homework-list-row').getBoundingClientRect(), br=b.getBoundingClientRect();
        const badge=b.closest('.pp-homework-list-row').querySelector('.pp-homework-state').getBoundingClientRect();
        return br.left>=row.left&&br.right<=row.right&&Math.abs((br.top+br.bottom-badge.top-badge.bottom)/2)<1;
      });
      assert.equal(manageInside,true);
      assert.match(await more.getAttribute('aria-label'),/Practise your introduction/);
      assert.deepEqual(await page.evaluate(()=>window.previewHomeworkCalls),['eq.1']);
      await detail.locator('[data-assign]').click();
      await page.locator('dialog.pp-homework-assign[open]').getByRole('heading',{name:'Assign homework'}).waitFor();
      await page.locator('dialog.pp-homework-assign[open] [data-cancel]').click();
      await detail.locator('[data-manage="demo-hw-2"]').click();
      const manage=page.locator('dialog.pp-homework-manage[open]');
      await manage.locator('[data-close]').waitFor();
      for(const size of [320,width]){
        await page.setViewportSize({width:size,height:800});
        for(const theme of ['dark','light']){
          await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
          const layout=await manage.evaluate(dialog=>{
            const title=dialog.querySelector('h3').getBoundingClientRect();
            const close=dialog.querySelector('[data-close]').getBoundingClientRect();
            const buttons=[...dialog.querySelectorAll('button')];
            return {
              fits:dialog.scrollWidth<=dialog.clientWidth+1&&close.left>=title.right&&close.top<title.bottom,
              shared:buttons.every(b=>b.matches('.pp-student-return,.native-add-button')&&
                getComputedStyle(b).fontFamily.includes('Source Sans 3')&&getComputedStyle(b).fontSize==='16px'),
              danger:!!dialog.querySelector('[data-unassign][data-variant="danger"]')
            };
          });
          assert.deepEqual(layout,{fits:true,shared:true,danger:true},theme+' '+size);
        }
      }
      await manage.locator('[data-close]').click();
      await detail.locator('[data-homework-id="demo-hw-1"]').click();
      await page.getByRole('dialog').getByRole('heading',{name:'Homework review'}).waitFor();
      await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
      assert.equal(await detail.getByRole('button',{name:'Add payment'}).count(),0);
      assert.equal(await detail.locator('[data-quick-report]').count(),0);
      await tabs.getByRole('button',{name:'Payments'}).click();
      await detail.getByText('Payments received',{exact:true}).waitFor();
      const form=detail.locator('#inline-payment-form');
      for(const field of ['Amount','Date']){
        const input=form.getByLabel(field);
        await input.scrollIntoViewIfNeeded();
        const box=await input.boundingBox();
        assert.deepEqual(await input.evaluate(el=>{
          const style=getComputedStyle(el);
          return [style.borderWidth,style.borderStyle];
        }),['1px','solid']);
        await input.focus();
        assert.equal(await input.evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
        assert.deepEqual(await input.boundingBox(),box);
      }
      await form.getByLabel('Amount').fill('15.50');
      await form.getByLabel('Date').fill('2026-12-20');
      await form.getByRole('button',{name:'Add payment'}).click();
      await detail.getByText('+15.5 BYN',{exact:true}).waitFor();
      await detail.getByText('+40 BYN',{exact:true}).waitFor();
      await assertDividers(detail.locator('.native-history-scroll'));
      if(width===1280)assert.equal(await detail.locator('.native-history-scroll > .native-history-row').first().evaluate(row=>row.offsetHeight),44);
      assert.equal(await form.getByLabel('Amount').inputValue(),'');
      const [saved]=await page.evaluate(()=>window.previewPaymentCalls);
      assert.equal(saved.p_amount,15.5);
      assert.equal(saved.p_date,'2026-12-20');
      assert.equal(saved.p_student_id,'1');
      assert.equal(await page.evaluate(()=>window.previewPaymentCalls.length),1);
      await tabs.getByRole('button',{name:'Lessons'}).click();
      await detail.getByText('Last lesson report',{exact:true}).waitFor();
      assert.equal(await detail.locator('#inline-payment-form').count(),0);
      const report=detail.locator('.native-lesson-toolbar').getByRole('button',{name:/Last lesson report/});
      if(width>768){
        const counter=await detail.locator('.native-student-completed').boundingBox();
        const link=await report.boundingBox();
        assert.ok(Math.abs(counter.y+counter.height/2-link.y-link.height/2)<2);
        assert.equal(await detail.locator('.student-lesson-columns > span').count(),4);
      }
      await report.click();
      await page.getByRole('dialog').getByText('2026-12-21',{exact:true}).waitFor();
      await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
      assert.match(await detail.locator('.native-history-scroll').innerText(),/2026-12-19/);
      await assertDividers(detail.locator('.native-history-scroll'));
      if(width===1280)assert.equal(await detail.locator('.native-history-scroll > .native-history-row').first().evaluate(row=>row.offsetHeight),44);
      const filter=detail.locator('summary[aria-label="Lesson filters"]');
      const dateFilter=detail.getByRole('combobox',{name:'Filter lesson dates'});
      const statusFilter=detail.getByRole('combobox',{name:'Filter lesson status'});
      assert.equal(await dateFilter.isVisible(),false);
      await filter.focus();
      await page.keyboard.press('Enter');
      await dateFilter.waitFor();
      const bounds=await detail.locator('.native-lesson-filters').boundingBox();
      assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width,'filter panel fits the viewport');
      await dateFilter.selectOption('past');
      assert.equal(await dateFilter.evaluate(el=>document.activeElement===el),true);
      await statusFilter.selectOption('conducted');
      assert.equal(await detail.locator('.native-lesson-filter-count').innerText(),'2');
      assert.equal(await detail.locator('[data-lesson-id="future"]').count(),0);
      assert.match(await detail.locator('.native-student-completed').innerText(),/2/);
      await page.keyboard.press('Escape');
      assert.equal(await dateFilter.isVisible(),false);
      assert.equal(await filter.evaluate(el=>document.activeElement===el),true);
      await filter.click();
      assert.equal(await statusFilter.inputValue(),'conducted');
      await dateFilter.selectOption('all');
      await statusFilter.selectOption('all');
      assert.equal(await detail.locator('.native-lesson-filter-count').count(),0);
      await detail.locator('.native-student-completed').click();
      assert.equal(await dateFilter.isVisible(),false);
      await tabs.getByRole('button',{name:'Notes'}).click();
      const notesList=detail.locator('#native-live-notes .native-divided-list').first();
      await notesList.getByRole('button').first().waitFor();
      await assertDividers(notesList);
      await notesList.getByRole('button').last().click();
      await detail.getByText('Earlier notes',{exact:true}).waitFor();
      await page.locator('#students-list [data-student-id="2"] button').click();
      await detail.getByText('No homework assigned',{exact:true}).waitFor();
      assert.equal(await detail.locator('[data-quick-report]').count(),0);
      assert.deepEqual(await page.evaluate(()=>window.previewHomeworkCalls),['eq.1','eq.2']);
      await page.close();
    }
  } finally {await browser.close()}
});

test('student card keeps its header, navigation and homework columns stable', {skip:!process.env.CHROME_BIN}, async()=>{
  const {chromium}=require('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--allow-file-access-from-files']});
  try {
    for(const [width,lang,scale] of [[1280,'ru',16],[820,'pl',16],[820,'ru',16],[390,'en',16],[320,'ru',16],[320,'ru',20]]){
      const page=await browser.newPage({viewport:{width,height:900}});
      page.setDefaultTimeout(4000);
      await page.goto(process.env.PP_STUDENT_CARD_URL||fixture.href);
      await page.addStyleTag({path:path.resolve(__dirname,'../legacy/classroom-assets/classroom.css')});
      await page.addScriptTag({path:path.resolve(__dirname,'../legacy/classroom-assets/classroom.js')});
      await page.evaluate(({lang,scale})=>{
        supabaseClient.rpc=async(name,args)=>{
          if(name!=='diagnostic_teacher'||args.p_action!=='history')throw Error('Unexpected RPC');
          return {data:[{id:'sample',title:'Placement',assignedAt:'2026-12-24',status:'assigned',topics:[]}]};
        };
        document.documentElement.style.fontSize=scale+'px';
        window.setLanguage(lang);
        homeworkRows.splice(0,homeworkRows.length,...['assigned','returned','submitted','reviewed','in_progress'].map((status,i)=>({
          id:String(i),title:i===1?'ДлинноеНазвание'.repeat(8):i===2?'Разговор на стойке регистрации в гостинице '.repeat(3):'Demo',status,
          first_in_progress_at:i===0?null:'2026-03-01T23:55:00Z',
          submitted_at:[null,'2026-03-04T00:00:00Z','2026-03-02T00:07:00Z','2026-03-01T23:55:59Z',null][i],
          assigned_at:(new Date().getUTCFullYear()-(i===1?1:0))+'-12-22'
        })));
        openPreviewStudents();
      },{lang,scale});
      if(width===820&&lang==='ru')await page.addStyleTag({content:'#native-student-detail {--pp-ui-caption:1rem}'});
      const detail=page.locator('#native-student-detail');
      for(const theme of ['dark','light']){
        await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
        let baseline,homeworkBadge;
        const badgeStyle=el=>{
          const css=getComputedStyle(el);
          return [css.height,css.borderRadius,css.fontFamily,css.fontSize,css.fontWeight,css.lineHeight,css.padding,css.borderWidth];
        };
        for(let i=0;i<5;i++){
          await detail.locator('.native-detail-tabs button').nth(i).click();
          if(i===0){
            homeworkBadge=await detail.locator('.pp-homework-state').first().evaluate(badgeStyle);
            const row=detail.locator('.pp-homework-list-row').first();
            await row.locator('.pp-homework-row').hover();
            assert.equal(await row.evaluate(el=>getComputedStyle(el).filter),
              theme==='light'?'brightness(0.92)':'brightness(1.16)');
            await page.mouse.move(0,0);
            assert.equal(await row.evaluate(el=>getComputedStyle(el).filter),'none');
          }
          if(i===1){
            const badges=await detail.locator('.native-history-status').all();
            assert.ok(badges.length>=2);
            const starts=await detail.locator('.native-history-status').evaluateAll(nodes=>
              nodes.map(el=>el.getBoundingClientRect().left));
            assert.equal(new Set(starts).size,1,JSON.stringify({lang,width,theme,starts}));
            for(const badge of badges)assert.deepEqual(await badge.evaluate(badgeStyle),homeworkBadge,lang+' '+theme+' '+width);
          }
          if(i===4)await detail.locator('.pp-diagnostic-history-row h4').waitFor();
          const geometry=await detail.evaluate(async el=>{
            await document.fonts.ready;
            return [...el.querySelectorAll('.native-selected-heading,.native-detail-tabs button')].map(node=>{
              const r=node.getBoundingClientRect(),s=getComputedStyle(node);
              const tabs=node.closest('.native-detail-tabs');
              return [Math.round(r.left+(tabs?.scrollLeft||0)),r.top+scrollY,r.width,r.height,s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight];
            });
          });
          assert.equal(new Set(geometry.slice(1).map(g=>g[1])).size,1);
          await page.waitForFunction(()=>{
            const b=document.querySelector('.native-detail-tabs .is-active');
            const r=b.getBoundingClientRect(),nav=b.parentElement.getBoundingClientRect();
            return r.left>=nav.left-1&&r.right<=nav.right+1;
          });
          baseline??=geometry;
          assert.deepEqual(geometry,baseline,lang+' '+theme+' tab '+i);
          if(i)continue;
          await detail.locator('.pp-homework-state').first().waitFor();
          const intervals=detail.locator('.pp-homework-interval');
          const unit=lang==='ru'?'мин':'min';
          assert.deepEqual(await intervals.allTextContents(),['—',{ru:'2 дн.',pl:'2 dni',en:'2 d'}[lang],'12 '+unit,'< 1 '+unit,'—']);
          assert.equal(await intervals.locator('svg').count(),3);
          const hint=require('../localization/'+lang+'.json')['homework.interval.hint'];
          assert.equal(await intervals.nth(2).getAttribute('title'),hint);
          assert.equal(await intervals.nth(2).getAttribute('aria-label'),'12 '+unit+' · '+hint);
          assert.equal(await intervals.first().isVisible(),width>500);
          const dates=await detail.locator('.pp-homework-date').allTextContents();
          const expected={ru:'22 дек',pl:'22 gru',en:'22 Dec'}[lang];
          assert.equal(dates[0],expected);
          assert.equal(dates[1],expected+' '+(new Date().getUTCFullYear()-1));
          const rows=await detail.locator('.pp-homework-list-row').evaluateAll(nodes=>nodes.map(node=>{
            const box=selector=>node.querySelector(selector).getBoundingClientRect();
            const badge=node.querySelector('.pp-homework-state'),s=getComputedStyle(badge);
            const {left,width,height}=box('.pp-homework-state');
            const date=box('.pp-homework-date');
            const aligned=Math.abs(date.y+date.height/2-box('.pp-homework-state').y-height/2)<1;
            const button=node.querySelector('.pp-homework-row'),style=getComputedStyle(button);
            const compact=style.gridTemplateAreas.includes('date interval state');
            const spacing=style.paddingTop==='8px'&&style.paddingBottom===style.paddingTop&&
              (compact||style.columnGap==='14px')&&node.offsetHeight>=44;
            const semibold=getComputedStyle(node.querySelector('.pp-homework-title')).fontWeight==='600';
            const label=document.createRange();label.selectNodeContents(badge);
            return {spacing,semibold,aligned:aligned&&label.getClientRects().length===1,filled:s.borderWidth==='0px'&&s.backgroundColor!=='rgba(0, 0, 0, 0)',left,width,height,date:box('.pp-homework-date').left,menu:box('[data-manage]').left,
              centered:s.justifyContent==='center'&&s.alignItems==='center',
              fits:[node,...node.querySelectorAll('button,span,strong')].every(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1)};
          }));
          if(width===820&&lang==='ru'){
            const title=detail.locator('.pp-homework-title').nth(2);
            const lines=await title.evaluate(el=>{
              const range=document.createRange();
              range.selectNodeContents(el);
              return range.getClientRects().length;
            });
            assert.ok(lines>1,'Long homework titles must wrap at tablet width');
          }
          assert.equal(rows.length,5);
          assert.ok(new Set(rows.map(row=>row.width)).size>1);
          for(const row of rows){
            assert.deepEqual(row,{...rows[0],width:row.width},JSON.stringify({width,row}));
            assert.ok(row.spacing&&row.semibold);
            assert.ok(row.aligned&&row.filled&&row.fits&&row.centered,JSON.stringify({width,row}));
          }
        }
        assert.equal(baseline[1][5],scale*13/16+'px');
        assert.match(baseline[1][4],/Source Sans 3/);
      }
      await page.close();
    }
  }finally{await browser.close();}
});

test('homework interval uses only saved timestamps and the latest submission',()=>{
  const source=require('node:fs').readFileSync(path.resolve(__dirname,'../legacy/js/students.js'),'utf8');
  const code=source.slice(source.indexOf('function homeworkInterval('),source.indexOf('async function renderNativeHomework('));
  const messages=require('../localization/ru.json');
  const interval=require('node:vm').runInNewContext(code+';homeworkInterval',{esc:String,window:{ppSharedMessage:key=>messages[key]}});
  const first_in_progress_at='2026-01-31T23:55:00+01:00';
  const submitted_at='2026-02-01T00:07:00+01:00';
  for(const row of [{},{first_in_progress_at},{submitted_at},{first_in_progress_at:null,submitted_at},
    {first_in_progress_at,submitted_at:'invalid'},{first_in_progress_at,submitted_at:'2026-01-31T22:54:59Z'}]){
    assert.equal(interval({...row,assigned_at:'2026-01-01'}),'<span class="pp-homework-interval">—</span>');
  }
  const row={first_in_progress_at,submitted_at};
  assert.match(interval(row),/aria-label="12 мин ·/);
  assert.match(interval({...row,submitted_at:first_in_progress_at}),/aria-label="< 1 мин ·/);
  assert.match(interval({...row,submitted_at:'2026-02-01T01:55:00Z'}),/aria-label="3 ч ·/);
  assert.match(interval({...row,submitted_at:'2026-02-02T22:55:00Z'}),/aria-label="2 дн. ·/);
});
