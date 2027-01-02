"""Exercise the shared callout selection through the real FormattingToolbar."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from shutil import which
import json, os
from playwright.sync_api import sync_playwright

class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=os.environ.get('PP_CALLOUT_OUT','/tmp/pp-callout-list')))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/tests/staging/callout-list.fixture.html'

def select(p,start,end,start_offset=0,end_offset=None):
 p.locator('.mb-rich-input').evaluate('''(el,opt)=>{
  const text=(css,last)=>{
   const w=document.createTreeWalker(el.querySelector(css),NodeFilter.SHOW_TEXT);
   let n,chosen;while(n=w.nextNode()){chosen=n;if(!last)break;}return chosen;
  };
  el.focus();const a=text(opt.start,false),b=text(opt.end,true),r=document.createRange();
  r.setStart(a,opt.startOffset);r.setEnd(b,opt.endOffset===null?b.length:opt.endOffset);
  getSelection().removeAllRanges();getSelection().addRange(r);document.dispatchEvent(new Event('selectionchange'));
 }''',{'start':start,'end':end,'startOffset':start_offset,'endOffset':end_offset})

def apply(p,label='Tip'):
 p.get_by_role('button',name='Callout',exact=True).click()
 p.get_by_role('button',name=label,exact=True).click()

def check(p,inside,outside,tag='ul',starts=None,blank_count=0):
 editor=p.locator('.mb-rich-input');html=editor.inner_html()
 saved=json.loads(p.locator('#saved').text_content())['html']
 assert editor.locator('[data-callout="tip"] li').count()==inside,html
 assert editor.locator('li:not([data-callout] li)').count()==outside,html
 assert editor.locator('li').evaluate_all('(rows)=>rows.filter(n=>!n.textContent.trim()).length')==blank_count,html
 assert editor.locator('ul > :not(li),ol > :not(li)').count()==0,html
 if starts:assert editor.locator('ol').evaluate_all('(rows)=>rows.map(n=>n.start)')==starts,html
 p.get_by_role('button',name='Reopen').click()
 assert editor.inner_html()==saved, (editor.inner_html(),saved)
 p.get_by_role('button',name='Preview').click()
 preview=p.locator('[data-callout-preview]')
 assert preview.locator('[data-callout="tip"] li').count()==inside,html
 assert preview.locator('li:not([data-callout] li)').count()==outside,html
 if starts:assert preview.locator('ol').evaluate_all('(rows)=>rows.map(n=>n.start)')==starts,html
 p.get_by_role('button',name='Preview').click()
 return html

try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or which('chromium'),args=['--no-sandbox'])
  p=browser.new_page();errors=[];p.on('pageerror',lambda e: errors.append(str(e)))
  # Reproduce the exact report: select title plus list with a text-node endpoint.
  for width in [390,1366]:
   p.set_viewport_size({'width':width,'height':1000})
   for theme in ['light','dark']:
    for lang in ['ru','en','pl']:
     p.goto(base+f'?theme={theme}&lang={lang}');p.wait_for_selector('.mb-rich-input');select(p,'strong','li:last-child');apply(p)
     html=check(p,6,0)
     assert html.startswith('<div data-callout="tip">') and html.endswith('</div>'),html
     assert '<strong>Useful language</strong>' in html
     # Changing type and removing from this selection must not introduce another marker.
     select(p,'strong','li:last-child');apply(p,'Remember');assert p.locator('.mb-rich-input [data-callout="remember"]').count()==1
     select(p,'strong','li:last-child');apply(p,'Remove callout');assert p.locator('.mb-rich-input [data-callout]').count()==0
     assert p.locator('.mb-rich-input li').count()==6
  p.set_viewport_size({'width':1366,'height':1000})
  p.goto(base+'?sample=ordered');p.wait_for_selector('.mb-rich-input');select(p,'ol li:first-child','ol li:last-child');apply(p);check(p,3,0,tag='ol',starts=[5])
  p.goto(base+'?sample=partial');p.wait_for_selector('.mb-rich-input');select(p,'p:first-child','li:nth-child(2)');apply(p);check(p,2,1,starts=[5,7])
  p.goto(base+'?sample=partial');p.wait_for_selector('.mb-rich-input');select(p,'li:nth-child(2)','p:last-child');apply(p);check(p,2,1,starts=[5,6])
  p.goto(base+'?sample=partial');p.wait_for_selector('.mb-rich-input');select(p,'li:nth-child(2)','li:nth-child(3)');apply(p);check(p,2,1,starts=[5,6])
  p.goto(base+'?sample=blank');p.wait_for_selector('.mb-rich-input');select(p,'p:first-child','li:nth-child(2)');apply(p);check(p,2,1,blank_count=1)
  p.goto(base+'?sample=nested');p.wait_for_selector('.mb-rich-input');select(p,'p','em');apply(p);check(p,2,0)
  assert not errors,errors
  print('PASS 12 viewport/theme/language combinations; whole ordered list, partial list, intentional blank list row, nested list, type/remove, reopen and Preview')
  browser.close()
finally:server.shutdown()
