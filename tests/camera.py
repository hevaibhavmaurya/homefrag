"""Run with the built client served on localhost. No physical camera is used."""
import os
from playwright.sync_api import sync_playwright

url = os.getenv("HOMEFRAG_URL", "http://localhost:3000").rstrip("/")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),
        args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
              '--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    p=browser.new_page(viewport={'width':1152,'height':648})
    p.set_default_timeout(60000)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.goto(url + '/?test=arena')
    p.wait_for_function('!!window.homefrag')
    p.evaluate('homefrag.manual=true;homefrag.tick(.016)')
    p.screenshot(path='/tmp/camMenu.png')
    p.evaluate("""window.sensor=(alpha,beta)=>dispatchEvent(new DeviceOrientationEvent(
      'deviceorientation',{alpha,beta,gamma:0}))
    """)
    p.evaluate("() => {DeviceOrientationEvent.requestPermission=async()=>'granted'}")
    p.click('#cameraRange')
    p.wait_for_function("homefrag.aim.status==='Checking' || homefrag.aim.status==='No signal'")
    p.evaluate('sensor(5,90);sensor(0,90)')
    p.wait_for_function("homefrag.game.state==='play' && document.querySelector('video').videoWidth>0")
    p.evaluate('for(let i=0;i<120;i++)homefrag.game.step(1/60); homefrag.tick(.016)')
    assert p.evaluate("""homefrag.game.range && !homefrag.game.room?.visible &&
      getComputedStyle(document.querySelector('video')).visibility==='visible' &&
      document.querySelector('video').srcObject.active""")
    p.screenshot(path='/tmp/cameraTest.png')
    for a,b in [(35,90),(0,115)]:
        rotation=p.evaluate("""([a,b])=>{
           sensor(a,b)
           const {camera}=homefrag.game
           for(let i=0;i<24;i++)homefrag.aim.update(1/60,camera.quaternion)
           return camera.getWorldDirection(homefrag.aim.f).toArray()
        }""",[a,b])
        print(a,b,rotation,flush=True)
        assert (-rotation[0] if a else rotation[1])>.35
    p.click('#pause')
    p.click('[data-quit]')
    assert p.evaluate('document.querySelector("video").srcObject===null')
    p.evaluate("navigator.mediaDevices.getUserMedia=async()=>{throw new Error('Denied')};true")
    p.click('#start')
    p.wait_for_function("homefrag.aim.status==='Checking' || homefrag.aim.status==='No signal'")
    p.evaluate('sensor(5,90);sensor(0,90)')
    p.wait_for_function("document.querySelector('#cameraError').textContent.includes('Camera unavailable')")
    assert p.evaluate("homefrag.game.state==='menu'")
    assert not errors,errors
    print('Simulated camera, orientation, shutdown and denial passed')
    browser.close()
