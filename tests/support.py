"""Lobby and Support controls without contacting social networks."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ['CHROMIUM'], args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':844,'height':390},has_touch=True)
    page.add_init_script("""Object.defineProperty(navigator,'share',{configurable:true,value:async data=>window.shared=data.url})
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})""")
    page.goto(os.environ['HOMEFRAG_URL']+'/?join=ABCD')
    page.wait_for_selector('#weaponName:visible')
    icon = page.locator('#instagram')
    assert icon.is_visible() and icon.locator('svg').is_visible()
    assert not icon.text_content().strip(), 'Lobby shortcut should be icon-only'
    assert icon.get_attribute('aria-label') == 'Instagram support @hevaibhavmaurya'
    assert icon.get_attribute('href') == 'https://www.instagram.com/hevaibhavmaurya/'
    page.evaluate("dispatchEvent(new Event('beforeinstallprompt'))")
    for w,h in [(844,390),(667,375),(568,320),(390,844)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(400)
        bounds = icon.bounding_box()
        assert min(bounds['width'], bounds['height']) >= 44, bounds
        assert page.evaluate("""()=>{
          const boxes=['#instagram','#install','#menu footer small','#lab','#roomPlay'].map(s=>document.querySelector(s).getBoundingClientRect())
          return boxes.every((r,i)=>r.width>0&&r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&
            boxes.slice(i+1).every(b=>r.bottom<=b.top+1||b.bottom<=r.top+1||r.right<=b.left+1||b.right<=r.left+1))
        }"""),(w,h)
    page.tap('#options')
    page.get_by_role('button',name='Support',exact=True).tap()
    assert page.locator('#supportLinks a').evaluate_all('links=>links.map(a=>a.href)')==[
        page.get_attribute('#instagram','href'),'https://github.com/hevaibhavmaurya',
        'https://github.com/hevaibhavmaurya/homefrag/issues/new/choose']
    page.tap('#shareGame')
    assert page.evaluate('window.shared')=='https://homefrag.885870.xyz/'
    page.evaluate("Object.defineProperty(navigator,'share',{value:undefined})")
    page.tap('#shareGame')
    assert page.evaluate('window.copied')=='https://homefrag.885870.xyz/'
    page.tap('#closeOptions')
    assert not page.is_visible('#supportLinks')
    browser.close()
