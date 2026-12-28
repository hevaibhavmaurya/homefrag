"""Two independent browser sessions, simulated cameras and the actual vision worker."""
import os, base64
from pathlib import Path
fixture = os.getenv('POSE_FIXTURE')
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    errors = []
    url = os.getenv("HOMEFRAG_URL", "http://localhost:3000")
    def phone():
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"),
            args=["--enable-unsafe-swiftshader","--use-fake-device-for-media-stream",
                  "--use-fake-ui-for-media-stream"])
        page = browser.new_page(viewport={"width":844,"height":390}, has_touch=True)
        if fixture:
            photo = base64.b64encode(Path(fixture).read_bytes()).decode()
            page.add_init_script("""
              navigator.mediaDevices.getUserMedia = async () => {
                const picture = new Image()
                picture.src = 'data:image/jpeg;base64,""" + photo + """'
                await picture.decode()
                const c = document.createElement('canvas')
                c.width=844
                c.height=390
                const ctx=c.getContext('2d')
                const draw=()=>ctx.drawImage(picture,0,-34,c.width,c.height)
                draw()
                setInterval(draw,60)
                return c.captureStream(20)
              }
            """)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(110000)
        return page

    a,b = phone(),phone()
    a.goto(url)
    assert not a.workers or all("pose.worker" not in w.url for w in a.workers)
    a.tap("#lab")
    a.get_by_role("button", name="Host", exact=True).tap()
    code = a.locator(".roomStrip button").inner_text()[-4:]
    b.goto(url+"/?join="+code)
    b.tap("#lab")
    b.get_by_role("button",name="Join",exact=True).tap()
    for p in (a,b):
        p.locator("#cameraReady").wait_for()
    for owner,guest,slot in [(a,b,0),(b,a,1),(b,a,3)]:
        owner.get_by_label("Loadout",exact=True).tap()
        owner.tap(f'.kitSheet[open] [data-choice="{slot}"]')
        name=owner.locator('.mine small').last.inner_text()
        guest.wait_for_function("name=>document.querySelector('.roster article:not(.mine) small:last-child').innerText===name",arg=name)
    print("Both loadout previews updated before ready",flush=True)
    warmed = [w for w in a.workers if "pose.worker" in w.url]
    assert len(warmed)==1
    a.tap("#cameraReady")
    b.wait_for_function("document.querySelector('.roster article:not(.mine) span').textContent==='Ready'")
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
    if fixture:
        b.wait_for_function("document.querySelector('#hint').dataset.locked==='true'", timeout=15000)
        assert b.inner_text("#reticle")=="BODY"
    if fixture:
        b.evaluate("""() => {
          const label = document.querySelector('#confirmedAR')
          new MutationObserver(() => {
            if (label.getAnimations().length) window.hitCue = label.textContent.trim()
          }).observe(label, {childList:true})
        }""")
    b.tap("#shift")
    if fixture:
        a.wait_for_function("document.querySelector('#meters b').innerText==='473'", timeout=10000)
        b.wait_for_function("window.hitCue === 'HIT  27'", timeout=3000)
        assert not a.locator('#confirmedAR').text_content()
        print("Detected outfit and registered 27 points of chest damage on the other client")
    b.wait_for_function("document.querySelector('#meters').innerText.includes('29/30')")
    b.tap("#reloadAR")
    b.wait_for_function("document.querySelector('#meters').innerText.includes('30/30')")
    a.tap("#exit")
    for p in (a,b):
        p.wait_for_selector("#panel:visible")
        p.wait_for_function("document.querySelectorAll('video').length===1")
    assert [w for w in a.workers if "pose.worker" in w.url]==warmed
    assert not errors, errors
    print("Both in match, second phone fired, reloaded and both returned to lobby")
