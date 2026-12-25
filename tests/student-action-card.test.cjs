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
      assert.deepEqual(await page.evaluate(()=>window.previewHomeworkCalls),['eq.1']);
      await detail.locator('[data-assign]').click();
      await page.locator('dialog.pp-homework-assign[open]').getByRole('heading',{name:'Assign homework'}).waitFor();
      await page.locator('dialog.pp-homework-assign[open] [data-cancel]').click();
      await detail.locator('[data-manage="demo-hw-2"]').click();
      await page.locator('dialog.pp-homework-manage[open] [data-close]').click();
      await detail.locator('[data-homework-id="demo-hw-1"]').click();
      await page.getByRole('dialog').getByRole('heading',{name:'Homework review'}).waitFor();
      await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
      await detail.getByRole('button',{name:'Add payment'}).click();
      await page.locator('#student-payment-modal[open]').waitFor();
      assert.equal(await page.locator('#student-payment-id').inputValue(),'1');
      await page.locator('#student-payment-modal').getByRole('button',{name:'Close'}).click();
      await detail.getByRole('button',{name:'Last lesson report'}).click();
      await page.getByRole('dialog').getByText('2026-12-21',{exact:true}).waitFor();
      await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
      await tabs.getByRole('button',{name:'Payments'}).click();
      await detail.getByText('Payments received',{exact:true}).waitFor();
      await page.locator('#students-list [data-student-id="2"] button').click();
      await detail.getByText('No homework assigned',{exact:true}).waitFor();
      assert.equal(await detail.locator('[data-quick-report]').count(),0);
      assert.deepEqual(await page.evaluate(()=>window.previewHomeworkCalls),['eq.1','eq.2']);
      await page.close();
    }
  } finally {await browser.close()}
});
