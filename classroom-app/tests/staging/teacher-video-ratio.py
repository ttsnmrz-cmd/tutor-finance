"""Run with the path to built classroom.css. No media or external requests."""
from pathlib import Path
from shutil import which
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page()
    page.set_content("""<!doctype html><div class="mb-builder mb-student-preview">
      <div class="pp-teacher-video-rail" style="display:flex;flex-direction:column;height:600px">
        <div class="pp149-student-call pp149-teacher-call">
          <section class="pp149-panel" data-video-role="teacher">
            <div class="pp149-tiles">
              <div class="pp149-tile"><video></video><span>T</span></div>
              <div class="pp149-tile pp149-self"></div>
            </div>
            <div class="pp149-tools"><button></button><button></button><button></button><button></button></div>
          </section>
        </div>
        <aside class="mb-preview-notes"></aside>
      </div></div>""")
    page.add_style_tag(path=str(Path(sys.argv[1])))
    def box(selector):
        return page.locator(selector).bounding_box()
    for viewport, width in [(820,220),(1024,280),(1440,310),(1920,310),(1920,460)]:
        page.set_viewport_size({'width':viewport,'height':900})
        page.locator('.pp-teacher-video-rail').evaluate('(rail,w)=>rail.style.width=w+"px"',width)
        frame=box('.pp149-tile:first-child')
        panel=box('.pp149-panel')
        print(viewport,width,frame,panel['height'])
        assert abs(frame['width']*9/16-frame['height']) < 1
        assert frame['height'] <= 170.1
        assert frame['width'] >= min(width-55,300)
        assert panel['height'] <= 184
        assert box('.mb-preview-notes')['y'] >= panel['y']+panel['height']
        for button in page.locator('.pp149-tools button').all():
            rect=button.bounding_box()
            assert rect['x'] >= frame['x']+frame['width']
            assert rect['y']+rect['height'] <= panel['y']+panel['height']
    browser.close()
