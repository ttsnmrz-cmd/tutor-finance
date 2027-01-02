"""Run after building the spoiler-list fixture; check actual marker pixels against the first text line."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from pathlib import Path
from shutil import which
from io import BytesIO
import os
from PIL import Image
from playwright.sync_api import sync_playwright
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=os.environ.get('PP_SPOILER_OUT','/tmp/pp-spoiler-list')))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/tests/staging/spoiler-list.fixture.html'
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or which('chromium'),args=['--no-sandbox'])
  p=b.new_page()
  errors=[]
  p.on('pageerror',lambda e: errors.append(str(e)))
  for width in [390,820,1366]:
   p.set_viewport_size({'width':width,'height':1000})
   p.goto(base);p.wait_for_selector('ol li button.mb-text-spoiler')
   assert p.locator('ol').first.get_attribute('start')=='5'
   # The marker is not a DOM box. Give only the list marker a test color,
   # then measure its painted pixels, not the li or button's bounding box.
   p.add_style_tag(content='[data-spoiler-list-example] li::marker{color:#ff0000!important}')
   for dark in [True,False]:
    for open_ in [False,True,False]:
     button=p.locator('ol li button.mb-text-spoiler').first
     if (button.get_attribute('aria-pressed')=='true')!=open_:button.click()
     assert button.get_attribute('aria-pressed')==str(open_).lower()
     # All list-item spoilers must still align to their first line.
     for li in p.locator('[data-spoiler-list-example] li').all():
      li.scroll_into_view_if_needed()
      rect=li.bounding_box()
      first=li.locator('button.mb-text-spoiler').evaluate('el=>{const r=document.createRange();r.selectNodeContents(el);const q=r.getClientRects()[0];return {y:q.y,height:q.height}}')
      shot=Image.open(BytesIO(p.screenshot())).convert('RGB');px=shot.load()
      ys=[y for y in range(max(0,int(rect['y'])),min(shot.height,int(rect['y']+rect['height']+1))) for x in range(max(0,int(rect['x'])-45),int(rect['x'])) if px[x,y][0]>170 and px[x,y][1]<100 and px[x,y][2]<100]
      assert ys and min(ys)>=first['y']-2 and max(ys)<=first['y']+first['height']+2,(width,dark,open_,rect,first, (min(ys),max(ys)) if ys else [])
     inline=p.locator('[data-spoiler-list-example] button.mb-text-spoiler').filter(has_text='example').last
     assert inline.evaluate("el=>getComputedStyle(el).verticalAlign")=='baseline'
    if dark:p.get_by_role('button',name='Theme',exact=True).click()
  assert not errors,errors
  print('PASS 3 widths, 2 themes, revealed/concealed; actual marker pixels match first text lines')
  b.close()
finally:server.shutdown()
