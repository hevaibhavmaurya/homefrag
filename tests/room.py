"""Exercise the production renderer against synthetic pose data, without a camera."""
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
    x = page.locator("#magLabel").bounding_box()["x"]
    page.wait_for_timeout(250)
    page.evaluate("mock.camera.position.x=.56;mock.camera.rotation.x=-.467")
    step()
    assert page.locator("#magLabel").bounding_box()["x"] < x
    for _ in range(8):
        page.wait_for_timeout(70)
        step()
    assert page.inner_text("#noticeAR") == "+1 MAGAZINE"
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
    page.tap("#exit")
    assert not errors, errors
    print("Auto floor, translation, pickup, cover, hidden throw controls, fire, reload and loss passed")
    browser.close()
