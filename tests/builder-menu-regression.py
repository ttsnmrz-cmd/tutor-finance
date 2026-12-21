"""Run from repository root with Playwright and local Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright

import subprocess

module = subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import {positionActionsMenu} from './classroom-app/src/materials/positionActionsMenu.ts';console.log(positionActionsMenu.toString())"
], text=True)
fixture = """
<div id="teacher-app"><div class="native-layout pp-mobile-open">
<aside class="native-sidebar"><button data-native-tab="dashboard">Dashboard</button>
<button data-native-tab="students">Students</button><button data-native-tab="materials">Materials</button>
<div data-health-sidebar-alerts class="pp-health-sidebar-alerts">!</div>
<button data-native-tab="admin" data-platform-admin-sidebar>Admin</button>
<button data-native-tab="system-health" data-platform-health-sidebar>Health</button></aside>
<div id="classroom-materials-root"><div class="mb-builder mb-authoring">
<div class="mb-preview-text"><span style="color: rgb(78, 42, 132)">Example</span></div>
<div class="pp-exchange-dialog"><div class="pp-import-error"><div role="alert">Invalid JSON</div></div></div>
</div></div></div></div>
<div class="ml-preview" style="position:fixed;bottom:15px;right:15px;overflow:hidden;height:40px">
<div class="ml-menu-wrap"><button>...</button><div class="ml-menu"><button>Переименовать папку</button>
<button>Переместить</button><button>Удалить</button></div></div></div>
"""
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    for theme, width in [('light',1200), ('dark',375)]:
        page = browser.new_page(viewport={'width':width,'height':650})
        page.set_content(f'<html data-theme="{theme}"><body>{fixture}</body></html>')
        for path in ['legacy/css/design-system.css','legacy/classroom-assets/classroom.css']:
            page.add_style_tag(path=path)
        page.add_style_tag(content=':root{--pp-classroom-surface:rgba(255,255,255,.7);--pp-classroom-blur:blur(4px)}')
        expected = 'rgb(255, 255, 255)' if theme == 'light' else 'rgb(48, 40, 59)'
        assert page.locator('aside').evaluate('el=>getComputedStyle(el).backgroundColor') == expected
        assert page.locator('aside').evaluate('el=>getComputedStyle(el).backdropFilter') == 'none'
        assert page.evaluate("""()=>{
          const host=document.createElement('div');
          host.className='ml-preview';
          host.innerHTML='<div class="ml-list-panel">List</div>';
          document.body.append(host);
          const list=host.firstChild;
          const measure=()=>[list.getBoundingClientRect().top,list.offsetWidth,document.documentElement.scrollHeight].join();
          const before=measure();
          list.insertAdjacentHTML('beforebegin','<p role="status" class="ml-link-notice">Ссылка скопирована</p>');
          const stable=measure()===before && getComputedStyle(host.firstChild).position==='fixed';
          host.remove();
          return stable;
        }""")
        assert page.locator('aside > :visible').count() == 3
        assert page.locator('.mb-preview-text span').evaluate('el=>getComputedStyle(el).fontWeight') == '700'
        assert page.locator('[role=alert]').evaluate('el=>getComputedStyle(el).backgroundColor') != 'rgba(0, 0, 0, 0)'
        page.evaluate("()=>{window.cleanup=("+module+")(document.querySelector('.ml-menu'),()=>{});}")
        menu = page.locator('.ml-menu')
        box = menu.bounding_box()
        assert box and 0 <= box['y'] < box['y'] + box['height'] <= page.locator('.ml-menu-wrap > button').bounding_box()['y']
        assert 0 <= box['x'] and box['x'] + box['width'] <= width
        menu.locator('button').last.click(timeout=1500)
        page.evaluate('cleanup()')
        page.close()
    browser.close()
