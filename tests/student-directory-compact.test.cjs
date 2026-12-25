const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const fixture=pathToFileURL(path.resolve(__dirname,'staging/student-directory-compact.html'));

test('ten students fit in the compact directory while groups and balances remain available', {skip:!process.env.CHROME_BIN}, async()=>{
  const {chromium}=require('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--allow-file-access-from-files']});
  try {
    for(const [width,height,touch] of [[1280,720,false],[820,844,true],[390,844,true]]){
      const page=await browser.newPage({viewport:{width,height},hasTouch:touch});
      page.setDefaultTimeout(4000);
      await page.goto(process.env.PP_STUDENT_DIRECTORY_URL||fixture.href);
      const list=page.locator('#students-list'), rows=list.locator('.native-student-row');
      assert.equal(await rows.count(),10);
      assert.doesNotMatch(await list.innerText(),/Sample group|No group|без группы/i);
      for(const theme of ['dark','light']){
        await page.evaluate(theme=>{document.documentElement.dataset.theme=theme},theme);
        const metrics=await list.evaluate(el=>({visible:el.clientHeight,total:el.scrollHeight,bottom:el.lastElementChild.getBoundingClientRect().bottom}));
        assert.ok(metrics.total<=metrics.visible+1,`${width}x${height} ${theme} scroll: ${JSON.stringify(metrics)}`);
        assert.ok(metrics.bottom<=height,`${width}x${height} ${theme} last row off screen: ${metrics.bottom}`);
      }
      const student=rows.filter({hasText:/Student 1\b/}).getByRole('button');
      assert.match(await student.innerText(),/40 BYN/);
      if(touch)assert.ok((await student.boundingBox()).height>=44,'touch target remains at least 44px');
      await student.focus();
      await page.keyboard.press('Enter');
      assert.equal(await student.getAttribute('aria-pressed'),'true');
      assert.match(await page.locator('#native-student-detail').innerText(),/Sample group/);
      await page.locator('#native-tab-groups').click();
      assert.equal(await list.isVisible(),false);
      await page.locator('#groups-list').getByRole('button',{name:'Sample group'}).click();
      assert.match(await page.locator('#group-sample-group').innerText(),/Student 1\b/);
      await page.locator('#native-tab-individual').click();
      assert.equal(await list.isVisible(),true);
      await page.close();
    }
  } finally {await browser.close()}
});
