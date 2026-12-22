"""Run against pnpm dev with Python Playwright and Chromium (native undo requires real typing)."""
import sys
from shutil import which
from playwright.sync_api import sync_playwright

origin = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8769"
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=which("chromium"))
    page = browser.new_page(viewport={"width": 1500, "height": 900}, permissions=["clipboard-read", "clipboard-write"])
    page.set_default_timeout(5000)
    page.goto(origin + "/tests/staging/typing-shortcuts.fixture.html")
    editor = page.locator(".mb-rich-input:visible").last
    keys = page.keyboard
    editor.focus()
    keys.press("Control+End")
    keys.press("Space")
    assert editor.text_content().strip() == "Existing ->"

    for pair, symbol in [("->", "→"), ("--", "—")]:
        for prefix in ["", "Before "]:
            for key in ["Space", "Enter"]:
                editor.fill("")
                keys.type(prefix + pair)
                keys.press(key)
                assert editor.inner_text().strip() == prefix + symbol
                keys.press("Control+z")
                assert editor.inner_text().strip() == prefix + pair

    for literal in ["--help", "---", "word--", "https://example.org/->", "`code ->"]:
        editor.fill("")
        keys.type(literal + " ")
        assert editor.inner_text().strip() == literal
    for tag in ["a", "code"]:
        editor.evaluate("""(el,tag) => {
            el.innerHTML = '<' + tag + ' href="https://example.org">test</' + tag + '>';
            getSelection().collapse(el.firstChild.firstChild, 2);
        }""", tag)
        keys.type("-> ")
        assert "->" in editor.inner_text()

    editor.evaluate("(el) => { el.textContent = 'Left  right'; }")
    editor.evaluate("(el) => getSelection().collapse(el.firstChild, 5)")
    keys.type("-> middle")
    assert editor.inner_text() == "Left → middle right"

    editor.fill("")
    page.evaluate("navigator.clipboard.writeText('Pasted ->')")
    keys.press("Control+v")
    keys.press("Space")
    assert editor.inner_text().strip() == "Pasted ->"

    editor.fill("")
    keys.press("Control+b")
    keys.type("Bold")
    keys.press("Control+b")
    keys.type(" -> text --")
    keys.press("Enter")
    keys.type("Next")
    assert editor.locator("b,strong").inner_text() == "Bold"
    assert editor.inner_text() == "Bold → text —\nNext"
    page.locator(".mb-manual-save:visible").first.click()
    page.wait_for_function("sessionStorage.getItem('saved')?.includes('Next')")
    page.reload()
    assert editor.inner_text() == "Bold → text —\nNext"
    def check_note(note):
        note.focus()
        keys.type("-> ")
        assert note.inner_text().strip() == "→"
        keys.press("Control+z")
        assert note.inner_text().strip() == "->"
        note.fill("")
        keys.type("word-- --help ")
        keys.press("Control+b")
        keys.type("Bold")
        keys.press("Control+b")
        keys.type(" -> text --")
        keys.press("Enter")
        assert note.locator("b,strong").inner_text() == "Bold"
        assert note.inner_text().strip() == "word-- --help Bold → text —"

    page.locator(".mb-teacher-note-add").first.click()
    check_note(page.locator(".mb-teacher-note-card .mb-rich-input"))
    page.locator(".mb-mode-switch").first.click()
    assert "Bold → text —" in page.locator("#activity").inner_text()
    notes = page.locator(".mb-preview-notes .mb-rich-input")
    check_note(notes)
    page.reload()
    assert "Bold → text —" in notes.inner_text()

    page.goto(origin + "/tests/staging/typing-shortcuts.fixture.html?live")
    page.wait_for_selector(".mb-preview-notes div:not([inert]) > .mb-rich-field")
    check_note(notes)
    page.wait_for_function("sessionStorage.getItem('notes')?.includes('Bold → text —')")
    page.reload()
    page.wait_for_function("document.querySelector('.mb-preview-notes .mb-rich-input')?.innerText.includes('Bold → text —')")
    browser.close()
