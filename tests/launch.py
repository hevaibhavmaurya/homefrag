"""Hold the game bundle back to check the first paint and the installed app assets."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"),
                                 args=["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width":844,"height":390})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    pending = []
    page.route("**/assets/index-*.js", lambda route: pending.append(route))
    page.goto(os.getenv("HOMEFRAG_URL", "http://localhost:3000"),wait_until="commit")
    page.wait_for_selector("#launch:visible")
    assert not page.is_visible("#menu")
    page.wait_for_function("document.querySelector('#launch img').naturalWidth === 192")
    assert page.evaluate("getComputedStyle(document.body).backgroundColor") == "rgb(6, 19, 45)"
    assert page.locator('meta[name=theme-color]').get_attribute("content") == "#06132d"
    assert page.evaluate("""async () => {
      const url = document.querySelector('link[rel=manifest]').href
      const m = await (await fetch(url)).json()
      if (m.background_color !== '#06132d' || m.theme_color !== m.background_color) return false
      if (!m.icons.some(icon => icon.purpose === 'maskable')) return false
      const links = [...document.querySelectorAll('link[rel=icon],link[rel=apple-touch-icon]')]
      for (const item of [...links,...m.icons]) {
        const image = new Image()
        image.src = item.href || new URL(item.src,url)
        await image.decode()
        if (image.naturalWidth + 'x' + image.naturalHeight !== String(item.sizes)) return false
      }
      return links.length >= 2
    }""")
    page.screenshot(path="/tmp/homefrag-launch.png")
    assert pending
    for route in pending:
        route.continue_()
    page.unroute("**/assets/index-*.js")
    page.wait_for_selector("#roomPlay:visible")
    assert not page.is_visible("#launch")
    page.wait_for_function("!!navigator.serviceWorker.controller")
    page.context.set_offline(True)
    page.reload()
    page.wait_for_selector("#roomPlay:visible")
    page.wait_for_function("document.querySelector('#launch img').naturalWidth === 192")
    solo = Path("apps/web/dist/Homefrag-Solo.html")
    if solo.exists():
        page.goto(solo.resolve().as_uri())
        page.wait_for_selector("#start:visible")
        page.wait_for_function("document.querySelector('#launch img').naturalWidth === 192")
    assert not errors,errors
    print("Slow startup, icon sizes, offline restart and available standalone build passed")
    browser.close()
