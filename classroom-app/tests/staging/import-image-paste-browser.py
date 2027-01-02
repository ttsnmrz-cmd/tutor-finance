"""Run after building the import-image-paste fixture. Uses only synthetic media and mocked storage."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from shutil import which
import os
from playwright.sync_api import sync_playwright
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=os.environ.get('PP_IMPORT_PASTE_OUT','/tmp/pp-import-image-paste')))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/tests/staging/import-image-paste.fixture.html'
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or which('chromium'),args=['--no-sandbox'])
  p=b.new_page(viewport={'width':1366,'height':900})
  p.set_default_timeout(6000)
  errors=[];outside=[]
  p.on('pageerror',lambda e: errors.append(str(e)))
  def guard(route):
   if route.request.url.startswith(f'http://127.0.0.1:{server.server_port}/') or route.request.url.startswith(('blob:','data:')):route.continue_()
   else:outside.append(route.request.url);route.abort()
  p.route('**/*',guard)
  def open_(params=''):
   p.goto(base+'?'+params)
   p.wait_for_function("document.querySelector('.pp-exchange-audio-link input')?.value==='https://example.test/demo-recording.mp3'")
  def paste(locator,name='clipboard.png',mime='image/png'):
   return locator.evaluate("""(el,{name,mime})=>{
    const canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;
    const ctx=canvas.getContext('2d');const hue=[...name].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0)%360;ctx.fillStyle='hsl('+hue+',90%,45%)';ctx.fillRect(0,0,2,2);
    const bytes=Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),x=>x.charCodeAt(0));
    const data=new DataTransfer();data.items.add(new File([bytes],name,{type:mime}));
    const event=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data});el.dispatchEvent(event);return event.defaultPrevented;
   }""",{'name':name,'mime':mime})
  def selected(name):
   return p.locator(f'input[type=file][aria-label="{name}"]').evaluate('el=>el.files?.[0]?.name||""')
  def check_import_count(expected):
   p.wait_for_function(f'window.__demoImported && window.__demoUploads.length==={expected}')
  # The exact reported scenario: one image and an independently pasted audio URL.
  open_()
  original=p.locator('.pp-exchange-dialog textarea').input_value()
  # A single missing image can be filled from a neutral control in the dialog.
  assert paste(p.locator('.pp-import-validate'),'first.png')
  assert selected('Morning routine photo')=='first.png'
  assert p.locator('.pp-import-missing').count()==0
  assert p.locator('.pp-exchange-dialog textarea').input_value()==original
  assert p.locator('.pp-exchange-audio-link input').input_value()=='https://example.test/demo-recording.mp3'
  assert p.evaluate('window.__demoUploads.length===0')
  p.get_by_role('button',name='Import',exact=True).click()
  check_import_count(1)
  assert p.evaluate('window.__demoImported.plan.blocks[0].galleryImages[0].name')=='first.png'
  # Multiple slots: no ambiguous assignment, then explicit image request/cover.
  open_('multiple=1&theme=dark')
  assert paste(p.locator('.pp-import-validate'),'no-target.png')
  assert p.locator('.pp-exchange-link-error').count()==1
  assert not selected('Morning routine photo') and not selected('Morning routine illustration') and not selected('Cover illustration')
  audio=p.locator('.pp-exchange-audio-link input')
  assert not paste(audio,'not-audio.png')
  assert audio.input_value()=='https://example.test/demo-recording.mp3'
  for name,file in [('Morning routine photo','photo.png'),('Morning routine illustration','label.png'),('Cover illustration','cover.png')]:
   picker=p.locator(f'input[type=file][aria-label="{name}"]')
   row=picker.locator('xpath=..')
   row.click(position={'x':10,'y':10})
   assert paste(row,file)
   assert selected(name)==file
  assert paste(p.locator('input[type=file][aria-label="Morning routine photo"]'),'replacement.png')
  assert selected('Morning routine photo')=='replacement.png'
  assert p.locator('.pp-import-missing').count()==0
  assert p.evaluate('window.__demoUploads.length===0')
  p.get_by_role('button',name='Import',exact=True).click()
  check_import_count(3)
  assert p.evaluate('window.__demoImported.plan.blocks[0].galleryImages[0].name')=='replacement.png'
  assert p.evaluate('window.__demoImported.plan.blocks[1].labelImage.name')=='label.png'
  assert p.evaluate('!!window.__demoImported.plan.lessonCoverAsset.storagePath')
  # Native file selection replaces the pasted file through the same retained state.
  open_()
  assert paste(p.locator('.pp-exchange-request input[type=file]').first,'will-replace.png')
  from base64 import b64decode
  p.locator('input[type=file][aria-label="Morning routine photo"]').set_input_files({'name':'chosen.gif','mimeType':'image/gif','buffer':b64decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7')})
  assert selected('Morning routine photo')=='chosen.gif'
  p.get_by_role('button',name='Import',exact=True).click()
  check_import_count(1)
  assert p.evaluate('window.__demoImported.plan.blocks[0].galleryImages[0].name')=='chosen.gif'
  # Validate the existing file picker, plain text targets, localized hint and narrow layout.
  for lang in ['en','ru','pl']:
   for width in [1366,390]:
    for theme in ['light','dark']:
     p.set_viewport_size({'width':width,'height':900});open_(f'lang={lang}&theme={theme}')
     row=p.locator('[data-import-image-key]').first
     assert row.locator('.pp-exchange-paste-hint').is_visible()
     assert paste(row,'unsupported.bmp','image/bmp')
     assert not selected('Morning routine photo')
     assert p.locator('.pp-exchange-link-error').count()==1
     assert paste(row,'valid.png')
     assert selected('Morning routine photo')=='valid.png'
     assert p.locator('.pp-exchange-link-error').count()==0
     dialog=p.locator('.pp-exchange-dialog').bounding_box();rb=row.bounding_box()
     assert rb['x']>=dialog['x'] and rb['x']+rb['width']<=dialog['x']+dialog['width']+1
  assert not errors,errors
  assert not outside,outside
  print('PASS single/multiple/cover, no misrouting, replace, deferred upload, 12 language/theme/width cases')
  b.close()
finally:server.shutdown()
