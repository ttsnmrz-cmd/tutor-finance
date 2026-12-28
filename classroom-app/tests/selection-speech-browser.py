"""Run against Vite (default http://127.0.0.1:8769), using local Chromium."""
import os
from playwright.sync_api import sync_playwright

base = os.environ.get("TEST_VITE_URL", "http://127.0.0.1:8769")
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    for mode in ("teacher", "student"):
        page = browser.new_page()
        page.goto(f"{base}/tests/staging/selection-speech.fixture.html?{mode}")
        page.wait_for_selector("body[data-ready=true]")
        for index, (element, expected) in enumerate((
            ("pl", {"text": "symbolizować", "lang": "pl-PL", "voice": "pl"}),
            ("context", {"text": "hotel", "lang": "pl-PL", "voice": "pl"}),
            ("en", {"text": "Open the window.", "lang": "en-GB", "voice": "en-GB"}),
        )):
            page.locator("#" + element).evaluate("""node => {
              const range=document.createRange(), selection=getSelection();
              range.selectNodeContents(node);
              selection.removeAllRanges();
              selection.addRange(range);
            }""")
            page.locator(".mb-selection-popup .mb-preview-selection-actions button").first.evaluate("(button) => button.click()")
            page.wait_for_function("count => window.calls.length === count", arg=index + 1)
            assert page.evaluate("window.calls.at(-1)") == expected, (mode, element, page.evaluate("window.calls"))
        page.close()
        print(f"PASS {mode}: Polish word/context, English selection, correct requested browser voice")
