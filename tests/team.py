"""One browser with a simulated camera and three Socket.IO participants."""
import os
from playwright.sync_api import sync_playwright
from pathlib import Path

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"),
        args=["--enable-unsafe-swiftshader","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
    p=browser.new_page(viewport={"width":844,"height":390},has_touch=True)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.set_default_timeout(90000)
    p.goto(os.getenv("HOMEFRAG_URL","http://localhost:3000"))
    p.tap("#lab")
    p.get_by_label("Room format",exact=True).tap()
    p.tap('.kitSheet[open] [data-choice="3"]')
    p.get_by_role("button",name="Host",exact=True).tap()
    code=p.locator(".seats button").first.inner_text()[-4:]
    p.add_script_tag(path=str(Path(__file__).resolve().parents[1]/"apps/web/node_modules/socket.io-client/dist/socket.io.min.js"))
    p.evaluate("""async code=>{
      window.peers=[]
      for(let i=0;i<3;i++){
        const peer=io({forceNew:true})
        peers.push(peer)
        const paired=new Promise(resolve=>peer.once('state',resolve))
        peer.emit('pair',code)
        await paired
      }
      peers.forEach((peer,i)=>peer.emit('action',{type:'ready',weapon:1,mode:'camera',automatic:true}))
    }""",code)
    p.get_by_label("Loadout",exact=True).tap()
    p.tap('.kitSheet[open] [data-choice="0"]')
    p.tap("#cameraReady")
    p.wait_for_selector("#shift:visible")
    p.wait_for_selector('canvas[data-weapon="sidekick"]:visible')
    # The fake feed is green. Count opaque non-green pixels in the weapon layer.
    p.screenshot(path="/tmp/team.png")
    from PIL import Image
    view=Image.open("/tmp/team.png").crop((428,207,620,390)).convert("RGB")
    assert sum(1 for r,g,b in (view.get_flattened_data() if hasattr(view,"get_flattened_data") else view.getdata()) if max(r,g,b)-min(r,g,b)<55 and max(r,g,b)>10)>1300
    p.tap("#shift")
    p.wait_for_function("document.querySelector('#meters').innerText.includes('16/17')")
    assert not errors,errors
    print("2v2 pistol pixels and ammunition passed")
    browser.close()
