"""Hold a simulated iPhone upright and sideways, and check the menus and the real AR engine's camera."""
import os
from playwright.sync_api import sync_playwright
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
SENSORS="""
Object.defineProperty(navigator,'xr',{value:undefined})
DeviceMotionEvent.requestPermission=DeviceOrientationEvent.requestPermission=async()=>'granted'
setInterval(()=>{
  dispatchEvent(new DeviceMotionEvent('devicemotion',{acceleration:{x:0,y:0,z:0},accelerationIncludingGravity:{x:window.gravity??-9.8,y:0,z:0},rotationRate:{alpha:0,beta:0,gamma:0},interval:16}))
  dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:0,beta:0,gamma:-90}))
},16)
// The engine refuses desktop browsers. Everything else about it is real.
let engine
Object.defineProperty(window,'XR8',{get:()=>engine,set(value){
  engine=value
  if(!value?.run||value.patched)return
  value.patched=true
  const run=value.run
  value.run=(options)=>run.call(value,{...options,allowedDevices:'any'})
}})
"""
UPRIGHT,SIDEWAYS={'width':390,'height':844},{'width':844,'height':390}
OUT=os.getenv('SHOTS','/tmp')
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    c=b.new_context(viewport=UPRIGHT,device_scale_factor=2,has_touch=True,is_mobile=True,user_agent=UA,permissions=['camera'])
    p=c.new_page()
    p.set_default_timeout(30000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.add_init_script(SENSORS)
    p.goto(os.getenv('HOMEFRAG_URL','http://localhost:3000'))
    p.wait_for_function("document.body.dataset.screen==='menu'")
    def settled():
        p.evaluate("""async () => {
      await document.fonts.ready
      await Promise.allSettled(document.getAnimations().filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).map(a=>a.finished))
    }""")
    def box(q):
        return p.locator(q).first.bounding_box()
    def fills(q,view):
        r=box(q)
        assert abs(r['x'])<2 and abs(r['y'])<2 and abs(r['width']-view['width'])<2 and abs(r['height']-view['height'])<2,(q,r)
    def inside(q):
        for r in [e.bounding_box() for e in p.locator(q).all() if e.is_visible()]:
            assert r['x']>-2 and r['y']>-2 and r['x']+r['width']<392 and r['y']+r['height']<846,(q,r)
    LAYOUT="""(root)=>[...document.querySelectorAll(root+' :is(h1,h2,h3,p,small,strong,button,input,select)')]
      .map((e)=>[e.id||e.textContent.slice(0,20),e.getBoundingClientRect()]).filter(([,r])=>r.width)
      .map(([name,r])=>innerWidth<innerHeight?[name,r.y,innerWidth-r.right,r.height,r.width]:[name,r.x,r.y,r.width,r.height])"""
    def same(upright,turned):
        assert len(upright)==len(turned)>4,(upright,turned)
        for a,b in zip(upright,turned):
            assert a[0]==b[0] and all(abs(x-y)<2 for x,y in zip(a[1:],b[1:])),(a,b)
    # Upright: the landscape menu lies sideways across the whole screen.
    assert not p.is_visible('#rotatePhone')
    assert p.evaluate('[document.body.offsetWidth,document.body.offsetHeight]')==[844,390]
    fills('body',UPRIGHT)
    fills('#view',UPRIGHT)
    inside('#menu button')
    lab=box('#lab')
    assert lab['height']>lab['width'],lab
    p.wait_for_selector("#weaponName:visible")
    settled()
    menu=p.evaluate(LAYOUT,'#menu')
    p.screenshot(path=OUT+'/iphone-menu.png')
    p.tap('#lab')
    p.wait_for_selector('.matchHall')
    settled()
    fills('#panel',UPRIGHT)
    inside('.matchHall button')
    lobby=p.evaluate(LAYOUT,'.matchHall')
    p.screenshot(path=OUT+'/iphone-lobby.png')
    p.evaluate('window.gravity=9.8')
    p.wait_for_function("getComputedStyle(document.body).transform.startsWith('matrix(0, -1')",timeout=2500)
    fills('#panel',UPRIGHT)
    inside('.matchHall button')
    p.evaluate('window.gravity=0')
    p.wait_for_timeout(350)
    assert p.evaluate("getComputedStyle(document.body).transform.startsWith('matrix(0, -1')")
    p.evaluate('window.gravity=-9.8')
    p.wait_for_function("getComputedStyle(document.body).transform.startsWith('matrix(0, 1')")
    p.get_by_label('Room code').fill('ABCD')
    p.locator('#panel').evaluate('d=>d.close()')
    p.tap('#options')
    p.screenshot(path=OUT+'/iphone-settings.png')
    inside('#closeOptions')
    p.tap('#closeOptions')
    # Start room tracking with portrait lock and keep the same XR session on both sides.
    p.tap('#roomPlay')
    p.wait_for_selector('#roomView, #rotatePhone:modal')
    assert not p.is_visible('#rotatePhone'), 'Room tracking blocked by rotation prompt'
    p.wait_for_function("document.querySelector('#hint').textContent!=='Starting camera…'")
    p.wait_for_timeout(1000)
    for sign in [1,-1,1]:
        p.evaluate('window.gravity='+str(-sign*9.8))
        p.wait_for_function('document.body.dataset.turn==="'+str(sign)+'"')
        fills('#roomView',UPRIGHT)
        assert p.evaluate("(({width,height})=>[width,height])(document.querySelector('#roomView'))")==[780,1688]
        inside('#shift,#aimAR,#exit')
        assert p.is_visible('#shift') and p.is_visible('#aimAR')
        p.wait_for_function("""sign=>{
          const camera=XR8.Threejs.xrScene().camera
          const pivot=camera.getObjectByName('landscapeWeapon')
          return pivot && Math.abs(pivot.rotation.z+sign*Math.PI/2)<.001
        }""",arg=sign,timeout=6000)
    p.screenshot(path=OUT+'/iphone-locked.png')
    p.tap('#exit')
    p.wait_for_selector('#roomView',state='detached')
    # Turned: ordinary landscape again.
    p.set_viewport_size(SIDEWAYS)
    p.wait_for_function("getComputedStyle(document.body).transform==='none'")
    assert not p.is_visible('#rotatePhone')
    fills('#view',SIDEWAYS)
    lab=box('#lab')
    assert lab['width']>lab['height'],lab
    p.screenshot(path=OUT+'/iphone-turned.png')
    # Each element sits exactly where real landscape puts it.
    same(menu,p.evaluate(LAYOUT,'#menu'))
    p.tap('#lab')
    p.wait_for_selector('.matchHall')
    settled()
    same(lobby,p.evaluate(LAYOUT,'.matchHall'))
    p.locator('#panel').evaluate('d=>d.close()')
    p.tap('#roomPlay')
    p.wait_for_selector('#roomView')
    p.wait_for_function("document.querySelector('#hint').textContent!=='Starting camera…'")
    p.wait_for_timeout(1500)
    fills('#roomView',SIDEWAYS)
    assert p.evaluate("(({width,height})=>[width,height])(document.querySelector('#roomView'))")==[1688,780]
    p.screenshot(path=OUT+'/iphone-camera.png')
    # A viewport change must preserve tracking and controls.
    p.set_viewport_size(UPRIGHT)
    p.wait_for_function("document.body.dataset.turn==='1'")
    fills('#roomView',UPRIGHT)
    assert p.is_visible('#shift')
    p.tap('#exit')
    p.wait_for_selector('#roomView',state='detached')
    fills('body',UPRIGHT)
    p.tap('#lab')
    p.get_by_role("button",name="Host",exact=True).tap()
    code=p.locator(".roomStrip button").inner_text()[-4:]
    p.add_script_tag(path="apps/web/node_modules/socket.io-client/dist/socket.io.min.js")
    p.evaluate("""code=>{
      window.peer=io({forceNew:true})
      peer.emit('pair',code)
      peer.once('state',()=>peer.emit('action',{type:'ready',weapon:1,mode:'camera',automatic:true}))
    }""",code)
    p.tap('#cameraReady')
    p.wait_for_selector('#shift:visible',timeout=75000)
    for sign in [1,-1]:
        p.evaluate('window.gravity='+str(-sign*9.8))
        p.wait_for_function('document.body.dataset.turn==="'+str(sign)+'"')
        fills('video:not(#video)',UPRIGHT)
        fills('canvas[data-weapon]',UPRIGHT)
        inside('#shift')
        assert not p.is_visible('#rotatePhone')
    p.tap('#exit')
    assert not errors,errors
    print('Sideways iPhone menus, locked room tracking, real landscape and full-screen AR camera passed',flush=True)
    b.close()
