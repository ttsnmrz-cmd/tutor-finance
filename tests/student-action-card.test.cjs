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
          const x=el.firstElementChild,y=x?.nextElementSibling;
          return {border:getComputedStyle(el).borderTopWidth,first:getComputedStyle(x).borderBottomWidth,last:getComputedStyle(el.lastElementChild).borderBottomWidth,
            separation:y.getBoundingClientRect().top-x.getBoundingClientRect().bottom};
        });
        assert.deepEqual({border,first,last,separation},{border:'1px',first:'1px',last:'0px',separation:0});
      }
      await assertDividers(page.locator('#students-list'));
      await assertDividers(detail.locator('#native-homework-panel .native-divided-list'));
      const more=detail.locator('[data-manage="demo-hw-1"]');
      const manageInside=await more.evaluate(b=>{
        const row=b.closest('.pp-homework-list-row').getBoundingClientRect(), br=b.getBoundingClientRect();
        return br.left>=row.left&&br.right<=row.right&&Math.abs((br.top+br.bottom-row.top-row.bottom)/2)<1;
      });
      assert.equal(manageInside,true);
      assert.match(await more.getAttribute('aria-label'),/Practise your introduction/);
      assert.deepEqual(await page.evaluate(()=>window.previewHomeworkCalls),['eq.1']);
      await detail.locator('[data-assign]').click();
      await page.locator('dialog.pp-homework-assign[open]').getByRole('heading',{name:'Assign homework'}).waitFor();
      await page.locator('dialog.pp-homework-assign[open] [data-cancel]').click();
      await detail.locator('[data-manage="demo-hw-2"]').click();
      await page.locator('dialog.pp-homework-manage[open] [data-close]').click();
      await detail.locator('[data-homework-id="demo-hw-1"]').click();
      await page.getByRole('dialog').getByRole('heading',{name:'Homework review'}).waitFor();
      await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
      assert.equal(await detail.getByRole('button',{name:'Add payment'}).count(),0);
      assert.equal(await detail.locator('[data-quick-report]').count(),0);
      await tabs.getByRole('button',{name:'Payments'}).click();
      await detail.getByText('Payments received',{exact:true}).waitFor();
      const form=detail.locator('#inline-payment-form');
      await form.getByLabel('Amount').fill('15.50');
      await form.getByLabel('Date').fill('2026-12-20');
      await form.getByRole('button',{name:'Add payment'}).click();
      await detail.getByText('+15.5 BYN',{exact:true}).waitFor();
      await detail.getByText('+40 BYN',{exact:true}).waitFor();
      await assertDividers(detail.locator('.native-history-scroll'));
      assert.equal(await form.getByLabel('Amount').inputValue(),'');
      const [saved]=await page.evaluate(()=>window.previewPaymentCalls);
      assert.equal(saved.p_amount,15.5);
      assert.equal(saved.p_date,'2026-12-20');
      assert.equal(saved.p_student_id,'1');
      assert.equal(await page.evaluate(()=>window.previewPaymentCalls.length),1);
      await tabs.getByRole('button',{name:'Lessons'}).click();
      await detail.getByText('Last lesson report',{exact:true}).waitFor();
      assert.equal(await detail.locator('#inline-payment-form').count(),0);
      await detail.getByRole('button',{name:'View',exact:true}).click();
      await page.getByRole('dialog').getByText('2026-12-21',{exact:true}).waitFor();
      await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
      assert.match(await detail.locator('.native-history-scroll').innerText(),/2026-12-19/);
      await assertDividers(detail.locator('.native-history-scroll'));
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
