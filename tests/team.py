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
    assert p.inner_text("#cameraReady").lower()=="play"
    assert not p.locator("#duel").count() and "Depth AR" not in p.inner_text("#panel")
    p.screenshot(path="/tmp/livelo.png")
    p.evaluate("DeviceOrientationEvent.requestPermission=async()=>'granted';true")
    p.tap("#cameraReady")
    p.wait_for_selector("#shift:visible")
    p.wait_for_selector('canvas[data-weapon="sidekick"]:visible')
    # The fake feed is green. Count opaque non-green pixels in the weapon layer.
    p.screenshot(path="/tmp/team.png")
    from PIL import Image
    view=Image.open("/tmp/team.png").crop((428,207,620,390)).convert("RGB")
    assert sum(1 for r,g,b in (view.get_flattened_data() if hasattr(view,"get_flattened_data") else view.getdata()) if max(r,g,b)-min(r,g,b)<55 and max(r,g,b)>10)>1300
    # Rotate the phone around its camera axis. Compare the gun silhouette,
    # excluding the HUD and coloured fake-camera background.
    p.evaluate("""() => {
      window.roll=(alpha)=>dispatchEvent(new DeviceOrientationEvent("deviceorientation",{alpha,beta:0,gamma:0}))
      roll(0)
    }""")
    p.wait_for_timeout(300)
    p.evaluate("roll(35)")
    p.wait_for_timeout(600)
    p.screenshot(path="/tmp/lean.png")
    def centre(image):
        pixels=[x for x in range(image.width) for y in range(image.height)
                if max(image.getpixel((x,y)))-min(image.getpixel((x,y)))<55 and max(image.getpixel((x,y)))>10]
        return sum(pixels)/len(pixels)
    leaned=Image.open("/tmp/lean.png").crop((428,207,620,390)).convert("RGB")
    assert abs(centre(view)-centre(leaned))>4
    p.evaluate("roll(0)")
    print("Gyro changed weapon silhouette",flush=True)
    p.tap("#shift")
    p.wait_for_function("document.querySelector('#meters').innerText.includes('16/17')")
    p.tap("#pauseAR")
    p.wait_for_selector("#liveBreak:visible")
    p.screenshot(path="/tmp/paused.png")
    p.tap("[data-resume]")
    p.wait_for_selector("#liveBreak",state="hidden")
    p.tap("#liveBelt [data-kind=smoke]")
    p.wait_for_function("document.querySelector('#liveBelt [data-kind=smoke]').disabled")
    p.wait_for_function("document.querySelector('#liveMist').getContext('2d').getImageData(288,144,1,1).data[3]>5",timeout=20000)
    p.screenshot(path="/tmp/mist.png")
    p.tap("#liveBelt [data-kind=frag]")
    p.wait_for_function("document.querySelector('#liveBelt [data-kind=frag]').textContent.includes('0')")
    print('Pause, resume, visible smoke and frag inventory passed')
    p.evaluate("""peers[0].emit('action',{type:'cast',kind:'frag',range:3,travel:3,age:50,target:0});true""")
    p.wait_for_function("document.querySelector('#meters b').innerText==='275'")
    assert p.evaluate("Number(document.querySelector('#liveDamage').style.opacity)>0.15")
    p.screenshot(path="/tmp/injury.png")
    p.set_viewport_size({"width":390,"height":844})
    p.wait_for_selector("#rotatePhone[open]")
    p.set_viewport_size({"width":844,"height":390})
    p.wait_for_selector("#rotatePhone",state="hidden")
    p.wait_for_selector("#shift:visible")
    assert p.inner_text('#meters b')=='275'
    print('Remote blast, injury and portrait recovery passed')
    assert not errors,errors
    print("2v2 pistol pixels and ammunition passed")
    browser.close()
