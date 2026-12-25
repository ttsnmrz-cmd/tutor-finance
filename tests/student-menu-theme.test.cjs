const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

const fixture=pathToFileURL(path.resolve(__dirname,'staging/student-menu-theme.html'));
const luminance=rgb=>rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(c=>{
  const v=c/255;
  return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);

test('student Telegram action is readable in dark and light hover, with keyboard focus', {skip:!process.env.CHROME_BIN}, async()=>{
  const {chromium}=require('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--allow-file-access-from-files']});
  try {
    for(const width of [390,1200]){
      const page=await browser.newPage({viewport:{width,height:820}});
      page.setDefaultTimeout(4000);
      await page.goto(process.env.PP_STUDENT_MENU_URL||fixture.href);
      for(const theme of ['dark','light']){
        await page.evaluate(theme=>{document.documentElement.dataset.theme=theme},theme);
        await page.getByRole('button',{name:'Student actions'}).click();
        const item=page.getByRole('button',{name:'Edit Telegram settings'});
        const deleteItem=page.getByRole('button',{name:'Delete student'});
        const styles=(control)=>control.evaluate(el=>{
          const s=getComputedStyle(el);
          return [s.color,s.backgroundColor,s.outlineStyle,s.outlineWidth];
        });
        const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
        const idle=await styles(item);
        await item.hover();
        const [text,bg]=await styles(item);
        assert.ok(contrast(text,bg)>=4.5,`${theme}/${width} hover: ${text} on ${bg}`);
        assert.notEqual(bg,idle[1],theme+'/'+width+' hover has a visible cue');
        await page.mouse.move(0,0);
        await page.getByRole('button',{name:"Edit student's info"}).focus();
        await page.keyboard.press('Tab');
        assert.equal(await item.evaluate(el=>el.matches(':focus-visible')),true);
        const [fg,focusBg,outline,w]=await styles(item);
        assert.equal(outline,'solid');assert.equal(w,'2px');
        if(theme==='dark'){
          assert.ok(contrast(fg,focusBg)>=4.5);
          const danger=await styles(deleteItem);
          await deleteItem.hover();
          assert.equal((await styles(deleteItem))[0],danger[0],'danger color stays distinct');
        }
        await item.click();
        await page.getByRole('status').getByText('Telegram settings opened (preview only)').waitFor();
      }
      await page.close();
    }
  } finally {await browser.close()}
});
