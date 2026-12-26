"""Two independent browser sessions, simulated cameras and the actual vision worker."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    errors = []
    url = os.getenv("HOMEFRAG_URL", "http://localhost:3000")
    def phone():
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"),
            args=["--enable-unsafe-swiftshader","--use-fake-device-for-media-stream",
                  "--use-fake-ui-for-media-stream"])
        page = browser.new_page(viewport={"width":844,"height":390}, has_touch=True)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(90000)
        return page

    a,b = phone(),phone()
    a.goto(url)
    a.tap("#lab")
    a.get_by_role("button", name="Host", exact=True).tap()
    code = a.locator(".seats button").inner_text()[-4:]
    b.goto(url+"/?join="+code)
    b.tap("#lab")
    b.get_by_role("button",name="Join",exact=True).tap()
    for p in (a,b):
        p.locator("#cameraReady").wait_for()
    a.tap("#cameraReady")
    b.wait_for_function("document.querySelector('.seats').innerText.includes('✓')")
    assert a.is_visible("#panel") and b.is_enabled("#cameraReady")
    print("First phone ready, second phone enabled", flush=True)
    b.screenshot(path="/tmp/hfsecond.png")
    b.tap("#cameraReady")
    for p in (a,b):
        p.wait_for_selector("#shift:visible")
        assert not p.is_visible("#panel")
        print(p.inner_text("#hint"), flush=True)
    assert b.is_visible('canvas[data-weapon="carbine"]')
    b.screenshot(path="/tmp/fight.png")
    b.tap("#shift")
    b.wait_for_function("document.querySelector('#meters').innerText.includes('29/30')")
    b.tap("#reloadAR")
    b.wait_for_function("document.querySelector('#meters').innerText.includes('30/30')")
    a.tap("#exit")
    for p in (a,b):
        p.wait_for_selector("#panel:visible")
        p.wait_for_function("document.querySelectorAll('video').length===1")
    assert not errors, errors
    print("Both in match, second phone fired, reloaded and both returned to lobby")
