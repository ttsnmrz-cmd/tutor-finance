"""Run against Vite (or pass the published fixture URL) with Playwright and Chromium."""
import os, sys
from playwright.sync_api import sync_playwright, expect

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8769/tests/staging/text-emoji.fixture.html'
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
    for width, theme, lang, label in [(1440, 'light', 'en', 'Emoji'), (390, 'dark', 'ru', 'Эмодзи')]:
        mobile = width < 500
        page = browser.new_page(viewport={'width': width, 'height': 850}, has_touch=mobile, is_mobile=mobile)
        page.set_default_timeout(6000)
        page.goto(f'{URL}?theme={theme}&lang={lang}')
        editor = page.locator('.mb-rich-input:visible').last
        trigger = page.get_by_role('button', name=label, exact=True).last
        palette = page.locator('.mb-text-emoji-popover')
        cdp=page.context.new_cdp_session(page)
        cdp.send('DOM.enable')
        cdp.send('CSS.enable')
        def check_emoji_font(selector):
            page.evaluate("document.fonts.load('20px PP Lesson Emoji', '😊🎯❤️')")
            page.locator(selector).first.scroll_into_view_if_needed()
            page.screenshot()
            root=cdp.send('DOM.getDocument')['root']['nodeId']
            node=cdp.send('DOM.querySelector',{'nodeId':root,'selector':selector})['nodeId']
            uses=cdp.send('CSS.getPlatformFontsForNode',{'nodeId':node})['fonts']
            assert any(f['isCustomFont'] and f['glyphCount'] and 'Noto Color Emoji' in f['familyName'] for f in uses), uses
        def choose(locator):
            locator.tap() if mobile else locator.click()
        def select(start, end):
            editor.focus()
            editor.evaluate('''(el,[start,end])=>{
                const text=document.createTreeWalker(el,NodeFilter.SHOW_TEXT).nextNode();
                getSelection().setBaseAndExtent(text,start,text,end);
            }''', [start, end])

        expect(editor).to_have_text('Left middle right')
        select(5, 5)
        choose(trigger)
        expect(palette).to_have_css('background-color', 'rgb(41, 36, 53)' if theme == 'dark' else 'rgb(244, 245, 247)')
        check_emoji_font('.mb-text-emoji-popover button')
        bounds=palette.bounding_box()
        assert bounds and 0 <= bounds['x'] and bounds['x'] + bounds['width'] <= width
        choose(palette.get_by_role('button', name='😊', exact=True))
        expect(editor).to_have_text('Left 😊middle right')
        editor.evaluate("(el)=>el.dataset.fontCheck='editor'")
        check_emoji_font('[data-font-check=editor]')
        assert editor.evaluate('el=>el.querySelector("img,[data-mec-image]")===null')
        page.keyboard.press('Control+z')
        expect(editor).to_have_text('Left middle right')

        select(5, 11)
        choose(trigger)
        page.keyboard.press('Escape')
        expect(palette).to_have_count(0)
        expect(trigger).to_be_focused()

        select(5, 11)
        choose(trigger)
        choose(page.locator('.mb-builder-toolbar').first)
        expect(palette).to_have_count(0)
        expect(editor).to_have_text('Left middle right')

        select(5, 11)
        choose(trigger)
        choose(palette.get_by_role('button', name='❤️', exact=True))
        expect(editor).to_have_text('Left ❤️ right')
        page.locator('.mb-manual-save:visible').first.click()
        page.wait_for_function("sessionStorage.getItem('pp123-lesson')?.includes('Left ❤️ right')")
        assert page.evaluate('pp123Exchange().blocks[0].content')=='Left ❤️ right'
        page.reload()
        expect(editor).to_have_text('Left ❤️ right')
        page.locator('.mb-mode-switch:visible').first.click()
        expect(page.locator('#activity')).to_contain_text('Left ❤️ right')
        if page.locator('#activity[data-cover-open]').count():
            page.locator('.mb-student-next:visible:enabled').first.click()
        preview=page.locator('#activity').get_by_text('Left ❤️ right', exact=True).last
        preview.evaluate("(el)=>el.dataset.fontCheck='preview'")
        check_emoji_font('[data-font-check=preview]')
        page.goto(f'{URL}?theme={theme}&lang={lang}&role=student')
        expect(page.locator('#activity')).to_contain_text('Left ❤️ right')
        if page.locator('#activity[data-cover-open]').count():
            page.locator('.mb-student-next:visible:enabled').first.click()
        student=page.locator('#activity').get_by_text('Left ❤️ right', exact=True).last
        student.evaluate("(el)=>el.dataset.fontCheck='student'")
        check_emoji_font('[data-font-check=student]')
        print(f'PASS {width}px {theme} {lang}: caret, selection, undo, dismissal, save, Preview, exchange')
        page.close()
