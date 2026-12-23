"""Run with the URL of the isolated #139 two-exercise staging fixture."""
import sys
from shutil import which
from playwright.sync_api import sync_playwright


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page()
    for width, theme in [(1320, 'dark'), (390, 'light')]:
        page.set_viewport_size(dict(width=width, height=820))
        page.goto(sys.argv[1] + '?lang=en&theme=' + theme)
        for label in ['Exercise catalog', 'Grammar', 'Present and past', 'Present Continuous']:
            page.get_by_role('button', name=label, exact=True).click()

        path = page.locator('.dc-path')
        assert path.locator('[aria-current]').inner_text() == 'Present Continuous'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert path.bounding_box()['y'] < page.locator('.dc-tabs').bounding_box()['y']
        for ancestor, current, count in [
            ('Present and past', 'Present and past', 1),
            ('Grammar', 'Grammar', 1),
            ('British English', 'All exercises', 2),
        ]:
            path.get_by_role('button', name=ancestor).click()
            assert path.locator('[aria-current]').inner_text() == current
            assert page.locator('.dc-row').count() == count

        page.locator('.dc-row').first.click()
        correct = page.locator('[data-correct=true]')
        correct.wait_for()
        if theme == 'dark':
            for selector in ['[data-correct=true]', '.pp-diagnostic-toolbar-icon',
                             '.pp-diagnostic-attachment button', '.mb-student-next',
                             '.pp-diagnostic-copy summary']:
                assert page.locator(selector).evaluate_all(
                    'els => els.length && els.every(el => parseInt(getComputedStyle(el).color.slice(4)) > 180)'
                ), selector
        previous = page.locator('.mb-student-previous').first
        following = page.locator('.mb-student-next').first
        assert previous.is_disabled() and following.is_enabled()
        page.locator('.pp-diagnostic-hints').click()
        assert correct.count() == 0
        following.click()
        assert previous.is_enabled() and following.is_disabled()
        previous.click()
        assert previous.is_disabled()
    browser.close()
