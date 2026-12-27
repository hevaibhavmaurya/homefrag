"""Tap and hold Aim with real touches, then fire, and check the sights and text selection."""
import os,time
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    c=b.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True)
    p=c.new_page()
    p.set_default_timeout(70000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(os.getenv('HOMEFRAG_URL','http://localhost:3000')+'/?test=arena')
    p.wait_for_function('!!window.homefrag')
    p.evaluate('homefrag.manual=true')
    p.click('#browse')
    p.click('#selectGun')
    p.click('#range')
    p.wait_for_function("homefrag.game.state==='play'")
    cdp=c.new_cdp_session(p)
    def at(q,i):
        r=p.locator(q).bounding_box()
        return {'x':r['x']+r['width']/2,'y':r['y']+r['height']/2,'id':i}
    # Touches carry their own clock, so a slow computer cannot turn a tap into a hold.
    clock=time.time()
    def touch(kind,*points,after=0):
        global clock
        clock+=after/1000
        cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':list(points),'timestamp':clock})
    def tap(point,ms=60):
        touch('touchStart',point,after=500)
        touch('touchEnd',after=ms)
    def sights():
        on=p.evaluate('homefrag.game.aiming')
        assert on==p.evaluate("document.querySelector('#aim').classList.contains('lit')")
        return on
    aim,fire=at('#aim',0),at('#fire',1)
    tap(aim)
    assert sights(),'a tap keeps the sights up'
    tap(fire)
    tap(fire,700)
    assert sights(),'firing leaves the sights up'
    tap(aim)
    assert not sights(),'a second tap lowers them'
    touch('touchStart',aim,after=500)
    touch('touchStart',aim,fire,after=500)
    assert sights()
    # touchEnd lists the fingers that lift.
    touch('touchEnd',aim,after=200)
    assert not sights(),'letting go of a long press lowers them'
    touch('touchEnd')
    touch('touchStart',aim)
    touch('touchCancel')
    assert sights(),'a touch the phone takes away keeps them up'
    tap(aim)
    assert not sights()
    # Every combat button refuses the browser's own long press, and nothing starts a selection.
    blocked=p.evaluate("""()=>['fire','aim','reload','throw','aimAR'].map(id=>
      !document.getElementById(id).dispatchEvent(new Event('touchstart',{bubbles:true,cancelable:true})))""")
    assert all(blocked),blocked
    assert p.evaluate("""()=>['#fire span','#ammo','#guns button'].every(q=>
      !document.querySelector(q).firstChild?.dispatchEvent(new Event('selectstart',{bubbles:true,cancelable:true})))""")
    # The one-time transfer code must still be copyable.
    assert p.evaluate("document.querySelector('#leaders').dispatchEvent(new Event('selectstart',{bubbles:true,cancelable:true}))")
    assert p.evaluate('String(getSelection())')==''
    assert not errors,errors
    print('Tap and hold sights, firing, interrupted touches and text selection passed')
    b.close()
