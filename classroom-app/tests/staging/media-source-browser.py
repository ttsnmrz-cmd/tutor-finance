"""Run after building the media-source fixture. All external demo URLs are blocked."""
import os
from shutil import which
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from playwright.sync_api import sync_playwright
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=os.environ.get('PP_MEDIA_SOURCE_OUT','/tmp/pp-media-source')))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/tests/staging/media-source.fixture.html'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or which('chromium'), args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1366,'height':900})
 p.set_default_timeout(6000)
 errors=[];blocked=[]
 def guard(route):
  if route.request.url.startswith(f'http://127.0.0.1:{server.server_port}/') or route.request.url.startswith('blob:'):route.continue_()
  else:blocked.append(route.request.url);route.abort()
 p.route('**/*',guard);p.on('pageerror',lambda e: errors.append(str(e)))
 def navigate(ex='drive-audio',lang='en',preview=False):
  p.goto(f'{base}?exercise={ex}&lang={lang}'+('&preview=1' if preview else ''))
  p.wait_for_selector('.mb-media-preview' if preview else '.mb-media-editor',state='attached' if preview else 'visible')
 def link(expected):
  a=p.locator('.mb-media-editor .mb-media-source a')
  a.wait_for()
  assert a.get_attribute('href')==expected and a.inner_text()==expected
  assert a.get_attribute('target')=='_blank' and a.get_attribute('rel')=='noopener noreferrer'
  return a
 for lang,labels in [('en','Media link'),('ru','Ссылка на медиа'),('pl','Link do multimediów')]:
  for w in [1366,820,390]:
   p.set_viewport_size({'width':w,'height':900})
   navigate(lang=lang)
   for dark in [True,False]:
    a=link('https://drive.google.com/file/d/synthetic-example/view?resourcekey=demo')
    assert p.locator('.mb-media-source span').inner_text()==labels
    colors=p.locator('.mb-media-kind button').first.evaluate("e=>({bg:getComputedStyle(e).backgroundColor,ink:getComputedStyle(e).color})")
    if dark:
     assert colors['bg']=='rgb(57, 49, 71)' and colors['ink']=='rgb(238, 234, 247)',colors
    box=a.bounding_box();card=p.locator('.mb-media-card').bounding_box()
    assert box['x']+box['width']<=card['x']+card['width']+1,(w,lang,box,card)
    if dark:p.get_by_role('button',name='Theme',exact=True).click()
 print('PASS 18 theme / language / viewport combinations')
 p.set_viewport_size({'width':1366,'height':900})
 for ex,url in [('direct-video','https://example.test/lesson-video.mp4?source=demo'),('youtube','https://www.youtube.com/watch?v=DemoVideo01'),('legacy-youtube','https://youtu.be/DemoVideo01?t=5')]:
  navigate(ex)
  link(url)
 navigate('uploaded')
 p.wait_for_selector('.mb-media-card audio')
 assert p.locator('.mb-media-source').count()==0
 navigate()
 p.get_by_role('button',name='Audio',exact=True).click()
 p.get_by_role('textbox',name='Media link',exact=True).fill('https://example.test/another.mp3?v=3')
 p.get_by_role('button',name='Add',exact=True).click()
 p.wait_for_selector('.mb-media-source a[href="https://example.test/another.mp3?v=3"]')
 p.wait_for_timeout(1200)
 p.reload()
 p.wait_for_selector('.mb-media-source a[href="https://example.test/another.mp3?v=3"]')
 navigate(preview=True)
 assert p.locator('.mb-media-source').count()==0
 assert not errors,errors
 print('PASS direct, Drive, YouTube, legacy, stored audio; add, save, reload, no link in Preview; external requests blocked for synthetic links')
 b.close()
server.shutdown()
