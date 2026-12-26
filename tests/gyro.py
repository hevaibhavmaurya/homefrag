"""Exercise the actual standalone bundle, including gyro permissions and range shots."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"),
        args=["--enable-unsafe-swiftshader","--use-angle=swiftshader",
              "--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
    p=b.new_page(viewport={"width":390,"height":844},has_touch=True)
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.set_default_timeout(60000)
    p.context.set_offline(True)
    p.goto(Path("apps/web/dist/Homefrag-Solo.html").resolve().as_uri())
    p.wait_for_function("!!window.homefrag")
    p.evaluate("""() => {
      homefrag.manual=true
      window.sensor=(alpha,beta)=>dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha,beta,gamma:0}))
      DeviceOrientationEvent.requestPermission=async()=>'denied'
    }""")
    p.tap("#range")
    p.wait_for_function("homefrag.game.state==='play'")
    assert 'Blocked' in p.inner_text('#gyro')
    p.evaluate("""() => {DeviceOrientationEvent.requestPermission=async()=>'granted'}""")
    p.tap('#gyro')
    p.wait_for_function("homefrag.aim.status==='No signal'")
    p.evaluate("""sensor(110,65);for(let i=0;i<120;i++)homefrag.game.step(1/60);homefrag.tick(.02)""")
    assert 'Gyro on' in p.inner_text('#gyro')
    p.screenshot(path='/tmp/gyro.png')
    def turn():
        angles=p.evaluate("""() => {
          const {game,aim}=homefrag
          const a=game.camera.quaternion.clone()
          return [[140,65],[110,90]].map(([alpha,beta])=>{
            sensor(alpha,beta)
            for(let i=0;i<25;i++)aim.update(1/60,game.camera.quaternion)
            return a.angleTo(game.camera.quaternion)
          })
        }""")
        assert min(angles)>.35,angles
    turn()
    p.tap('#gyro')
    p.evaluate('homefrag.tick(.02)')
    assert p.evaluate('homefrag.game.camera.quaternion.w>.999')
    p.tap('#fire')
    p.evaluate('homefrag.game.step(1/60)')
    assert p.evaluate('homefrag.game.hits>0')
    p.tap('#pause')
    p.tap('#gyroMode')
    assert not p.evaluate('homefrag.aim.seen')
    p.tap('#quit')
    print('Arena permission denial, retry, late motion, rotation, recenter, hit and touch selection passed')
    p.tap('#cameraRange')
    p.evaluate('sensor(26,80)')
    p.wait_for_function("homefrag.game.state==='play' && document.querySelector('video').videoWidth>0")
    p.evaluate('homefrag.tick(.02)')
    turn()
    assert not errors,errors
    print('Camera range simulation passed')
    b.close()
