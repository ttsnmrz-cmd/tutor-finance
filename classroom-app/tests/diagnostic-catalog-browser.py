"""Run with the URL of the isolated Diagnostics catalog staging fixture."""
import sys
from shutil import which
from playwright.sync_api import sync_playwright


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page()
    for width, theme in [(1320, 'dark'), (390, 'light')]:
        page.set_viewport_size(dict(width=width, height=820))
        page.goto(sys.argv[1] + '?lang=en&theme=' + theme)
        def show_tree():
            if page.locator('.ul-show').is_visible():
                page.locator('.ul-show').click()

        def folder(name):
            show_tree()
            return page.locator('.ul-link').get_by_text(name, exact=True)

        folder('Diagnostics').click()
        show_tree()
        language = folder('British English')
        language.wait_for()
        assert not page.locator('.ul-diagnostic-tree select').count()
        language.hover()
        if language.evaluate('e => e.scrollWidth <= e.clientWidth'):
            assert not language.get_attribute('title')
        assert language.locator('..').evaluate('e => getComputedStyle(e).backgroundColor') == 'rgba(0, 0, 0, 0)'
        page.locator('.pp-diagnostic .ml-import-icon').click()
        dialog = page.locator('.pp-diagnostic-import-dialog')
        assert dialog.locator('.pp-import-step').count() == 3
        assert dialog.evaluate('d => d.scrollWidth <= d.clientWidth')
        assert dialog.locator('fieldset').evaluate('el => getComputedStyle(el).borderTopWidth') == '0px'
        assert dialog.locator('.pp-import-validate').evaluate('el => getComputedStyle(el).textAlign') == 'center'
        file_field = dialog.locator('input[type=file]').bounding_box()
        paste_field = dialog.locator('fieldset textarea').bounding_box()
        assert abs(file_field['width'] - paste_field['width']) < 1
        dialog.locator('.pp-diagnostic-ai-menu > button').click()
        assert dialog.locator('.pp-diagnostic-ai-actions').is_visible()
        page.keyboard.press('Escape')
        assert dialog.is_visible()
        page.keyboard.press('Escape')
        page.set_default_timeout(4000)
        for name in ['Exercises','Grammar']:
            folder(name).click()
        folder('Present perfect and past').click()
        assert page.locator('.dc-row').count() == 4
        assert not page.locator('input[type=checkbox]').count()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.locator('.dc-primary').click()
        page.locator('.dc-row').first.click()
        assert page.locator('.dc-main input[type=checkbox]').first.evaluate('el => el.indeterminate')
        page.locator('.ul-search-toggle').click()
        page.locator('.ul-search input').fill('since')
        page.locator('.dc-row').click()
        page.locator('.dc-path').get_by_text('Grammar').click()
        assert page.locator('.dc-list :checked').count() == 2
        page.locator('.dc-bar .dc-primary').click()
        page.locator('.dc-review .dc-row').first.click()
        page.locator('.dc-review .pp-tests-body').wait_for()
        page.locator('.dc-review input').fill('Review '+theme)
        page.get_by_role('button', name='Move down').first.click()
        page.locator('.pp-diagnostic-assignment .pp-diagnostic-picker').click()
        page.get_by_role('option').nth(1).click()
        page.locator('.pp-diagnostic-assignment button[type=submit]').click()
        page.locator('.dc-row').get_by_text('Review '+theme).wait_for()
        assert not page.locator('input[type=checkbox]').count()
        folder('Present and past').click()
        folder('Present Continuous').click()
        assert page.locator('.dc-row').count() == 1
        page.locator('.dc-row').first.click()
        correct = page.locator('[data-correct=true]')
        correct.wait_for()
        assign = page.locator('.pp-diagnostic-assignment button[type=submit]')
        assert assign.is_disabled()
        page.locator('.pp-diagnostic-assignment .pp-diagnostic-picker').click()
        page.keyboard.press('ArrowDown')
        page.keyboard.press('Enter')
        assert assign.is_enabled()
        page.locator('.pp-diagnostic-attachment button').first.click()
        page.locator('.pp-diagnostic-attachment .pp-diagnostic-picker').click()
        assert page.get_by_role('option').count() == 2
        page.keyboard.press('Escape')
        page.locator('.pp-diagnostic-attachment button').first.click()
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
