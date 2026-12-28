"""Exercise the production renderer against synthetic pose data, without a camera."""
import os
from playwright.sync_api import sync_playwright

LOCKED = os.getenv('LOCKED_PORTRAIT') == '1'
TRACKER = """
const T=window.THREE,scene=new T.Scene(),camera=new T.PerspectiveCamera(46,844/390,.01,30)
scene.add(camera)
const renderer=new T.WebGLRenderer({canvas:document.querySelector('#overlay').previousElementSibling,alpha:true})
renderer.setSize(innerWidth,innerHeight)
if (innerHeight>innerWidth) {
  camera.aspect=innerWidth/innerHeight
  camera.fov=T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(23))/camera.aspect))
  camera.rotation.z=Math.PI/2
  camera.updateProjectionMatrix()
}
const module={pipelineModule:()=>({})}
window.mock={camera,scene,step(){camera.updateMatrixWorld();window.pipeline.onUpdate();renderer.render(scene,camera)}}
window.XR8={
GlTextureRenderer:module,Threejs:{...module,xrScene:()=>({scene,camera})},XrController:{...module,configure(){},hitTest(){return [{position:{x:0,y:-1.45,z:-2.6}}]}},
addCameraPipelineModules(m){window.pipeline=m.at(-1)},run(){window.pipeline.onStart()},stop(){},clearCameraPipelineModules(){}}
"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"),
                                 args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width":390,"height":844} if LOCKED else {"width":844,"height":390}, has_touch=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("Object.defineProperty(navigator,'xr',{value:undefined})")
    page.route("**/v1/xr/xr.js", lambda r: r.fulfill(content_type="text/javascript", body=TRACKER))
    page.goto(os.getenv("HOMEFRAG_URL", "http://localhost:3000"))
    page.tap("#roomPlay")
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
    assert not page.is_visible("#mark")
    along = "y" if LOCKED else "x"
    x = page.locator("#magLabel").bounding_box()[along]
    page.wait_for_timeout(250)
    page.evaluate("mock.camera.position.x=.56;mock.camera.rotation.x=-.467")
    step()
    assert page.locator("#magLabel").bounding_box()[along] < x
    for _ in range(8):
        page.wait_for_timeout(70)
        step()
    assert page.inner_text("#noticeAR") == "+1 MAGAZINE"
    # Let the magazine respawn. Approach from behind while looking away.
    page.evaluate("""() => {const real=performance.now.bind(performance);let offset=0
      performance.now=()=>real()+offset
      for(let i=0;i<94;i++){offset+=105;mock.camera.rotation.x=0;mock.step()}
      mock.camera.rotation.y=Math.PI
      for(let i=0;i<22;i++){offset+=100;mock.camera.position.z-=.10;mock.step()}
    }""")
    assert not page.is_visible('#magLabel')
    assert page.inner_text('#noticeAR')=='+1 MAGAZINE'
    page.evaluate('mock.camera.rotation.y=0;mock.camera.rotation.x=-.467;mock.camera.position.z=0')
    page.wait_for_timeout(300)
    step()
    page.tap("#pauseAR")
    page.tap("#liveBreak [data-tool]")
    assert page.is_visible("#saveWalls")
    page.tap("#liveBreak [data-quit]")
    page.tap("#liveBreak [data-resume]")
    assert not page.is_visible("#liveBreak")
    page.tap("#wallAR")
    page.evaluate("mock.camera.rotation.y=-.3")
    step()
    page.tap("#wallAR")
    step()
    assert "Cover marked" in page.inner_text("#guideAR")
    page.tap("#undoAR")
    step()
    assert not page.is_visible("#cycleAR") and not page.is_visible("#fragAR")
    page.tap("#shift")
    step()
    assert "29/30" in page.inner_text("#meters")
    page.tap("#reloadAR")
    step()
    assert "Reloading" in page.inner_text("#hint")
    page.evaluate("pipeline.onUpdate({processCpuResult:{reality:{trackingStatus:'LOST'}}})")
    assert "Tracking paused" in page.inner_text("#hint")
    assert "return to the last tracked area" in page.inner_text("#hint")
    page.evaluate("pipeline.onUpdate({processCpuResult:{reality:{trackingStatus:'NORMAL'}}})")
    assert "Tracking paused" not in page.inner_text("#hint")
    page.evaluate("mock.camera.position.y+=0.8")
    step()
    assert "Height changed" in page.inner_text("#hint")
    page.tap("#exit")
    assert not errors, errors
    print("Auto floor, translation, pickup, cover, hidden throw controls, fire, reload and loss passed")
    browser.close()
