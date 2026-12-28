"""Run against a built Classroom assets directory. All requests intercepted locally."""
from pathlib import Path
from shutil import which
import re
import sys
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[3]
assets = Path(sys.argv[1])
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    for width,height,touch,workspace in [(1060,740,False,False),(820,980,True,True),(390,844,True,False)]:
        page = browser.new_page(viewport=dict(width=width,height=height),has_touch=touch)
        page.set_default_timeout(4000)
        page.route('**/*',lambda r:r.fulfill(content_type='text/html',body='<!doctype html><dialog class="app-card" id="pp-vocabulary-dialog"><div id="target"></div></dialog>') if r.request.is_navigation_request() else r.abort())
        page.goto('https://profiprofit.com/')
        for path in re.findall(r'href="/(legacy/css/[^"?]+\.css)',(root/'index.html').read_text()):
            page.add_style_tag(path=str(root/path))
        page.add_style_tag(path=str(assets/'classroom.css'))
        page.add_script_tag(path=str(assets/'classroom.js'))
        page.evaluate("""workspace=>{
          localStorage.setItem('profiprofit-language','en');
          const dialog=document.querySelector('dialog');
          if(workspace) dialog.dataset.vocabularyWorkspace='true';
          document.documentElement.dataset.theme=workspace?'light':'dark';
          const words=Array.from({length:139},(_,i)=>({word:'word '+i,ipa:'',translation:'translation '+i}));
          const metadata=Object.fromEntries(words.slice(0,3).map(({word},i)=>[word,{addedAt:null,sources:[{id:'lesson:'+i,title:'Lesson '+i}]}]));
          const client={supabaseUrl:'https://dmasuczggcxzrxasgoov.supabase.co',async rpc(name){
            if(!['get_secure_student_vocabulary_v2','get_secure_student_vocabulary_groups'].includes(name))throw Error(name);
            return {data:{revision:1,words,metadata,meaningGroups:{}}};
          }};
          window.mountProfiProfitVocabulary(document.querySelector('#target'),'synthetic',client,()=>dialog.close());
          dialog.showModal();
        }""",workspace)
        rows=page.locator('.pp-vocabulary-v2-table-word')
        rows.first.wait_for()
        assert rows.count()==139
        for group in page.locator('.pp-vocabulary-group-name').all()[:3]:
            group.click()
        for mode in ('grouped','list'):
            header=page.locator('.pp-vocabulary-v2-table-head')
            top=header.bounding_box()['y']
            area=page.locator('.pp-vocabulary-v2-rows')
            bounds=area.bounding_box()
            x=bounds['x']+bounds['width']*.45
            y=bounds['y']+bounds['height']*.9
            if touch:
                session=page.context.new_cdp_session(page)
                for _ in range(30):
                    if area.evaluate('e=>e.scrollHeight-e.clientHeight-e.scrollTop<1'):
                        break
                    session.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=x,y=y)]))
                    for step in (0.2,0.5,0.8):
                        point=dict(x=x,y=y-bounds['height']*step)
                        session.send('Input.dispatchTouchEvent',dict(type='touchMove',touchPoints=[point]))
                    session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
                    page.wait_for_timeout(80)
                session.detach()
            else:
                page.mouse.move(x,y)
                page.mouse.wheel(0,50000)
            page.wait_for_function("""() => {
                const e=document.querySelector('.pp-vocabulary-v2-rows');
                return e.scrollTop>0 && e.scrollHeight-e.clientHeight-e.scrollTop<1;
            }""")
            last=rows.last.bounding_box()
            assert top<last['y'] and last['y']+last['height']<=min(height,bounds['y']+bounds['height']+1)
            assert header.bounding_box()['y']==top
            print(width,mode,'last word visible',flush=True)
            if mode=='grouped':
                page.locator('.pp-vocabulary-v2-toolbar button').first.click()
        page.close()
    browser.close()
