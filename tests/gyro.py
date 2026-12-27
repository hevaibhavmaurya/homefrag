"""Standalone motion-only tests with a simulated device and video feed."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"),
        args=["--enable-unsafe-swiftshader","--use-angle=swiftshader",
              "--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
    p=b.new_page(viewport={"width":844,"height":390},has_touch=True)
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.set_default_timeout(70000)
    p.context.set_offline(True)
    p.goto(Path("apps/web/dist/Homefrag-Solo.html").resolve().as_uri())
    p.wait_for_function("!!window.homefrag")
    p.evaluate("""() => {
      homefrag.manual=true
      window.sensor=(alpha,beta)=>dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha,beta,gamma:0}))
      DeviceOrientationEvent.requestPermission=async()=>'denied'
    }""")
    assert not p.is_visible('#range') and not p.is_visible('#practice')
    p.tap("#start")
    p.wait_for_function("document.querySelector('#cameraError').textContent.includes('downloaded file')")
    assert p.evaluate("homefrag.game.state==='menu' && !document.querySelector('video').srcObject")
    p.evaluate("""() => {DeviceOrientationEvent.requestPermission=async()=>'granted'}""")
    p.tap('#start')
    p.wait_for_function("homefrag.aim.status==='No signal'")
    p.evaluate("sensor(110,65)")
    assert p.evaluate("homefrag.game.state==='menu'")
    p.evaluate("sensor(115,65)")
    p.wait_for_function("homefrag.game.state==='play' && document.querySelector('video').videoWidth>0")
    p.evaluate("for(let i=0;i<120;i++)homefrag.game.step(1/60);homefrag.tick(.02)")
    assert p.evaluate("!homefrag.game.room?.visible")
    # Real phones report motion continuously. A silent sensor correctly pauses play.
    p.evaluate("window.pulse=setInterval(()=>sensor(window.heading??115,window.tilt??65),60)")
    p.screenshot(path='/tmp/aimtest.png')
    p.mouse.move(300,200)
    p.mouse.down()
    p.mouse.move(550,100,steps=3)
    p.mouse.up()
    p.keyboard.down('ArrowRight')
    p.evaluate('homefrag.tick(.05)')
    p.keyboard.up('ArrowRight')
    assert p.evaluate('homefrag.game.camera.quaternion.w>.999')
    angles=p.evaluate("""() => {
      const {game,aim}=homefrag
      const a=game.camera.quaternion.clone()
      return [[145,65],[115,90]].map(([alpha,beta])=>{
        window.heading=alpha
        window.tilt=beta
        sensor(alpha,beta)
        for(let i=0;i<25;i++)aim.update(1/60,game.camera.quaternion)
        return a.angleTo(game.camera.quaternion)
      })
    }""")
    assert min(angles)>.35,angles
    p.tap('#gyro')
    p.evaluate('homefrag.tick(.02)')
    assert p.evaluate('homefrag.game.camera.quaternion.w>.999')
    p.tap('#fire')
    p.evaluate('homefrag.game.step(1/60)')
    assert p.evaluate('homefrag.game.shots>0')
    p.set_viewport_size({"width":390,"height":844})
    p.wait_for_function("document.body.offsetWidth===844 && getComputedStyle(document.body).transform!=='none'", timeout=2500)
    assert not p.is_visible('#rotatePhone')
    assert p.evaluate("homefrag.game.state==='play'")
    p.set_viewport_size({"width":844,"height":390})
    p.wait_for_selector("#rotatePhone",state="hidden")
    p.tap('#pause')
    p.tap('[data-quit]')
    assert p.evaluate("!document.querySelector('video').srcObject")
    p.evaluate('clearInterval(window.pulse)')
    assert not errors,errors
    print('Denied access, late sensors, rotation, no drag, recenter, camera and firing passed')
    b.close()
