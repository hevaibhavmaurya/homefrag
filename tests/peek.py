"""Lean past a marked wall and fire, using the production renderer without a camera."""
import os
from playwright.sync_api import sync_playwright

TRACKER = """
const T=window.THREE,scene=new T.Scene(),camera=new T.PerspectiveCamera(46,844/390,.01,30)
scene.add(camera)
const renderer=new T.WebGLRenderer({canvas:document.querySelector('#overlay').previousElementSibling,alpha:true})
renderer.setSize(844,390)
const module={pipelineModule:()=>({})}
window.mock={camera,scene,step(){camera.updateMatrixWorld();window.pipeline.onUpdate();renderer.render(scene,camera)}}
window.XR8={
GlTextureRenderer:module,Threejs:{...module,xrScene:()=>({scene,camera})},XrController:{...module,configure(){},hitTest(){return [{position:{x:0,y:-1.45,z:-2.6}}]}},
addCameraPipelineModules(m){window.pipeline=m.at(-1)},run(){window.pipeline.onStart()},stop(){},clearCameraPipelineModules(){}}
"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"),
                                 args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 844, "height": 390}, has_touch=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("Object.defineProperty(navigator,'xr',{value:undefined})")
    page.route("**/xr/xr.js", lambda r: r.fulfill(content_type="text/javascript", body=TRACKER))
    page.goto(os.getenv("HOMEFRAG_URL", "http://localhost:3000"))
    page.tap("#start")
    page.tap("#tracked")
    page.wait_for_function("!!window.pipeline")

    def step():
        page.evaluate("mock.step()")

    page.evaluate("mock.camera.rotation.x=-.5")
    for _ in range(27):
        step()
        page.wait_for_timeout(160)
        if page.inner_text("#mark") == "Reset":
            break
    assert page.inner_text("#mark") == "Reset"

    def look(x, pitch, yaw=0):
        # Walk there in small steps so tracking accepts the move.
        page.evaluate("""async ([x,pitch,yaw])=>{
          const c=mock.camera, from=c.position.x
          c.rotation.order='YXZ'
          for(let i=1;i<=16;i++){
            c.position.x=from+(x-from)*i/16
            c.rotation.set(pitch,yaw,0)
            mock.step()
            await new Promise(r=>setTimeout(r,60))
          }}""", [x, pitch, yaw])

    def corner(yaw):
        look(0, -.95, yaw)
        page.tap("#wallAR")
        step()

    # Mark a wall one metre ahead, covering the left side up to the centre line.
    corner(.75)
    assert page.inner_text("#wallAR") == "Set other end"
    corner(-.02)
    assert "Cover marked" in page.inner_text("#guideAR"), page.inner_text("#guideAR")

    def drone():
        return page.evaluate("""()=>{
          const seen=[]
          mock.scene.traverse(o=>{if(o.isMesh&&o.material.colorWrite===false&&o.visible)seen.push(o.geometry.drawRange.count)})
          return seen
        }""")
    assert 6 in drone(), "marked wall is not masking the scene"

    look(-.55, 0)
    page.screenshot(path="/tmp/peek-behind.png")
    page.tap("#shift")
    step()
    assert "29/30" in page.inner_text("#meters")
    hidden = page.evaluate("document.querySelector('#guideAR').textContent")
    look(.5, 0)
    page.screenshot(path="/tmp/peek-out.png")
    page.tap("#shift")
    step()
    step()
    assert "28/30" in page.inner_text("#meters")
    clear = page.evaluate("document.querySelector('#guideAR').hidden || !document.querySelector('#guideAR').textContent.includes('Barrel')")
    assert "Barrel blocked" in hidden, hidden
    assert clear, "barrel still blocked after leaning out"
    page.tap("#exit")
    assert not errors, errors
    print("Wall masks the room, stops the barrel behind it and clears when leaning out")
    browser.close()
