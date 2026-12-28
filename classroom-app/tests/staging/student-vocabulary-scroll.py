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
    app=(root/'legacy/js/app.js').read_text()
    opener=app[app.index('function ppOpenVocabulary('):app.index('window.ppOpenStudentVocabulary=')]
    for width,height,touch,workspace in [(1060,740,False,''),(844,740,False,'homework'),(820,980,True,'lesson'),(390,844,True,'homework')]:
        page = browser.new_page(viewport=dict(width=width,height=height),has_touch=touch)
        page.set_default_timeout(4000)
        page.route('**/*',lambda r:r.fulfill(content_type='text/html',body='<!doctype html><body></body>') if r.request.is_navigation_request() else r.abort())
        page.goto('https://profiprofit.com/?token=synthetic')
        for path in re.findall(r'href="/(legacy/css/[^"?]+\.css)',(root/'index.html').read_text()):
            page.add_style_tag(path=str(root/path))
        page.add_style_tag(path=str(assets/'classroom.css'))
        page.add_script_tag(path=str(assets/'classroom.js'))
        page.add_script_tag(content='let ppVocabularySaving=false;const homeworkText=en=>en;'+opener)
        page.evaluate("""workspace=>{
          localStorage.setItem('profiprofit-language','en');
          if(workspace){
            const overlay=document.createElement('div');
            overlay.id='student-live-material';
            overlay.dataset.compactStudentLive='true';
            if(workspace==='homework')overlay.dataset.mode='homework';
            document.body.append(overlay);
          }
          document.documentElement.dataset.theme=workspace?'light':'dark';
          const words=Array.from({length:139},(_,i)=>({word:'word '+i,ipa:'',translation:'translation '+i}));
          const metadata=Object.fromEntries(words.slice(0,3).map(({word},i)=>[word,{addedAt:null,sources:[{id:'lesson:'+i,title:'Lesson '+i}]}]));
          let revision=1;const meaningGroups=Object.create(null);
          const client={supabaseUrl:'https://dmasuczggcxzrxasgoov.supabase.co',async rpc(name,args){
            if(name==='rename_secure_student_vocabulary_word'){
             const from=args.p_old_word.trim().toLowerCase(),to=args.p_new_word.trim().toLowerCase();
             const found=words.find(w=>w.word.toLowerCase()===from);
             if(!found||args.p_expected_revision!==revision||words.some(w=>w!==found&&w.word.toLowerCase()===to))
              return {error:{message:'Rename conflict'}};
             for(const map of [metadata,meaningGroups]){
              if(from!==to&&Object.hasOwn(map,from)){
               Object.defineProperty(map,to,{value:map[from],writable:true,configurable:true,enumerable:true});
               delete map[from];
              }
             }
             found.word=args.p_new_word;
             return {data:++revision};
            }
            if(name==='save_secure_student_vocabulary_meanings'){
             if(args.p_expected_revision!==revision)return {error:{message:'Revision mismatch'}};
             const key=args.p_word.trim().toLowerCase();
             const entry={word:args.p_word,ipa:args.p_meanings[0].ipa,translation:args.p_meanings[0].translation};
             const existing=words.findIndex(w=>w.word.toLowerCase()===key);
             if(existing<0)words.push(entry);else words[existing]=entry;
             meaningGroups[key]=args.p_meanings;
             return {data:++revision};
            }
            if(!['get_secure_student_vocabulary_v2','get_secure_student_vocabulary_groups'].includes(name))throw Error(name);
            return {data:{revision,words,metadata,meaningGroups}};
          }};
          window.supabaseClient=client;
          ppOpenVocabulary();
        }""",workspace)
        rows=page.locator('.pp-vocabulary-v2-table-word')
        rows.first.wait_for()
        assert rows.count()==139
        assert bool(page.locator('dialog[data-vocabulary-workspace=true]').count())==bool(workspace)
        toggle=page.locator('.pp-vocabulary-collapse-all')
        assert toggle.get_attribute('aria-label')=='Collapse all'
        assert not page.locator('.pp-group-grip').count()
        assert page.locator('.pp-vocabulary-view').bounding_box()['width']>=76
        sort=page.locator('.pp-vocabulary-v2-sort').bounding_box()
        button=toggle.bounding_box()
        assert abs(sort['y']-button['y'])<2 and 0<=button['x']-sort['x']-sort['width']<=10
        assert not page.locator('.pp-vocabulary-group-name [aria-hidden]').count()
        assert toggle.locator('svg').bounding_box()['width']>=20
        toggle.click()
        if touch:
            titles=page.locator('.pp-vocabulary-group-name')
            before=titles.all_text_contents()
            a=titles.first.bounding_box()
            target=page.locator('[data-section]').nth(2).bounding_box()
            start=a['y']+a['height']/2
            end=target['y']+target['height']*.75
            session=page.context.new_cdp_session(page)
            for i in range(13):
                session.send('Input.dispatchTouchEvent',dict(type='touchMove' if i else 'touchStart',
                    touchPoints=[dict(x=a['x']+a['width']/2,y=start+(end-start)*i/12)]))
                if not i:
                    page.wait_for_timeout(320)
            session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
            session.detach()
            page.wait_for_timeout(100)
            assert titles.nth(2).inner_text()==before[0] and rows.count()==0
            print(width,'touch title drag OK',flush=True)
        assert rows.count()==0 and toggle.get_attribute('aria-label')=='Expand all'
        toggle.click()
        assert rows.count()==139
        page.locator('.pp-vocabulary-v2-table-head input').uncheck()
        for group in page.locator('.pp-vocabulary-group-name').all()[:3]:
            group.click()
            assert group.get_attribute('aria-expanded')=='false'
        for mode in ('grouped','list'):
            assert toggle.count()==int(mode=='grouped')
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
        if not touch:
            page.locator('.pp-vocabulary-v2-toolbar button').first.click()
            toggle.click()
            titles=page.locator('.pp-vocabulary-group-name')
            assert titles.first.evaluate('el=>getComputedStyle(el).borderTopWidth')=='0px'

            original=titles.all_text_contents()
            def drag(i,j):
                a,b=[titles.nth(idx).bounding_box() for idx in (i,j)]
                page.mouse.move(a['x']+8,a['y']+12)
                assert titles.nth(i).evaluate('el=>getComputedStyle(el).textDecorationLine')=='none'
                page.mouse.down()
                page.mouse.move(b['x']+8,b['y']+(b['height']-4 if j>i else 4),steps=8)
                page.wait_for_timeout(70)
                assert titles.nth(i).get_attribute('data-dragging')=='true'
                assert titles.nth(i).evaluate("el=>{const s=getComputedStyle(el);return s.boxShadow==='none'&&s.outlineStyle==='none'&&s.backgroundColor==='rgba(0, 0, 0, 0)'}")
                assert page.locator('dialog .pp-group-ghost').evaluate('e=>getComputedStyle(e).opacity')=='0.45'
                marker=page.locator('[data-section][data-drop]')
                assert marker.get_attribute('data-drop')==('after' if j>i else 'before')
                assert marker.evaluate("e=>getComputedStyle(e,'::after').height")=='3px'
                page.mouse.up()
                assert not page.locator('.pp-group-ghost,[data-drop],[data-dragging]').count()
                assert rows.count()==0
            drag(0,1)
            assert titles.nth(1).inner_text()==original[0]
            titles.nth(1).press('ArrowUp')
            assert titles.all_text_contents()==original
            drag(1,0)
            menu=page.locator('.pp-group-menu:popover-open')
            editor=page.locator('.pp-group-editor')
            def edit(idx,action,name):
                page.locator('.pp-group-more').nth(idx).click()
                assert menu.locator('button').count()==(2 if idx==-1 else 4)
                menu.locator('button').nth(action).click()
                editor.locator('label input').first.fill(name)
                if action==0:
                    editor.locator('input[type=checkbox]').last.check()
                editor.locator('button[type=submit]').click()
            edit(-1,0,'New group')
            idx=titles.all_text_contents().index('New group (1)')
            edit(idx,1,'Renamed')
            assert titles.nth(idx).inner_text()=='Renamed (1)'
            page.evaluate("document.querySelector('#pp-vocabulary-dialog').close()")
            page.wait_for_timeout(120)
            page.evaluate('ppOpenVocabulary()')
            titles.first.wait_for()
            assert titles.first.inner_text()==original[1] and titles.nth(idx).inner_text()=='Renamed (1)'
            page.locator('.pp-group-more').nth(idx).click()
            page.once('dialog',lambda d:d.accept())
            menu.locator('.pp-group-delete').click()
            assert 'Renamed (1)' not in titles.all_text_contents() and rows.count()==139
            print(width,'group actions and persistence passed',flush=True)
            page.locator('.pp-group-more').first.click()
            page.locator('.pp-group-menu:popover-open button').first.click()
            page.locator('.pp-group-editor label input').first.fill('Journey')
            page.locator('.pp-group-editor button[type=submit]').click()
            group=page.locator('[data-section]').filter(has=page.locator('.pp-vocabulary-group-name').filter(has_text=re.compile(r'^Journey(?: \(\d+\))?$')))
            add=group.locator('.pp-group-add')
            add.click()
            entry=group.locator('.pp-group-entry')
            term=entry.locator('[data-group-word]')
            translation=entry.locator('[data-group-translation]')
            term.press('Escape')
            add.click()
            entry.locator('button[type=button]').last.click()
            add.click()
            for i,word in enumerate(['bus stop','tram stop']):
                term.wait_for()
                assert term.evaluate("el=>el===document.activeElement && !el.value")
                term.fill(word)
                entry.locator('.pp-vocabulary-v2-inline-ipa').fill('test')
                translation.fill('остановка')
                if not i:
                    translation.press('Enter')
                else:
                    entry.locator('button[type=submit]').click()
                group.get_by_text(word,exact=True).wait_for()
                assert group.locator('.pp-vocabulary-v2-table-word').count()==i+1
                assert not entry.count(), 'Saving a word must close the entry and unlock vocabulary controls'
                for practise in (group.locator('.pp-vocabulary-group-practice'),
                                 page.locator('.pp-vocabulary-v2-toolbar button.primary')):
                    practise.click()
                    trainer=page.locator('.pp-vocabulary-training-scroll')
                    trainer.wait_for()
                    trainer.locator('xpath=preceding-sibling::button[1]').click()
                    trainer.wait_for(state='detached')
                page.locator('.pp-vocabulary-v2-search').fill(word)
                assert group.get_by_text(word,exact=True).is_visible()
                page.locator('.pp-vocabulary-v2-search').fill('')
                if not i:
                    add.click()
            add.click()
            term.fill('BUS STOP')
            assert entry.locator('button[type=submit]').is_disabled()
            term.fill('')
            term.press('Escape')
            assert group.locator('.pp-vocabulary-v2-table-word').count()==2
            print('PASS inline group entry, Enter, checkmark, duplicate and cancel',flush=True)
            label=group.get_by_text('bus stop',exact=True)
            label.click()
            field=group.locator('.pp-word-rename')
            field.fill('TRAM STOP')
            field.press('Enter')
            assert group.locator('[role=alert]').count()==1
            field.press('Escape')
            label.click()
            field.fill('train station')
            field.press('Enter')
            group.get_by_text('train station',exact=True).wait_for()
            page.evaluate("document.querySelector('#pp-vocabulary-dialog').close()")
            page.wait_for_timeout(120)
            page.evaluate('ppOpenVocabulary()')
            group.get_by_text('train station',exact=True).wait_for()
            assert group.locator('.pp-vocabulary-v2-table-word').count()==2
            assert group.locator('.pp-vocabulary-v2-inline-translation').first.input_value()=='остановка'
            print('PASS rename and reopen personal group',flush=True)
        page.close()
    browser.close()
