"""Drive the production AR overlay against a simulated camera pose and hit test."""
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    p=b.new_page(viewport={'width':844,'height':390},has_touch=True)
    p.set_default_timeout(70000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.add_init_script("Object.defineProperty(navigator,'xr',{value:undefined})")
    p.route('**/v1/xr/xr.js',lambda route:route.fulfill(content_type='application/javascript',body="""
    const camera=new THREE.PerspectiveCamera(60,2,.01,30)
    const scene=new THREE.Scene()
    scene.add(camera)
    const pipelineModule=()=>({})
    window.XR8={
        Threejs:{pipelineModule,xrScene:()=>({camera,scene})},
        XrController:{pipelineModule,configure(){},hitTest(){return [{position:{x:0,y:-.37,z:-2}}]}},
        GlTextureRenderer:{pipelineModule},
        addCameraPipelineModules(mods){window.pipeline=mods.at(-1)},
        clearCameraPipelineModules(){},stop(){window.stopped=true},run(){pipeline.onStart()}
    }
    """))
    p.goto(os.getenv('HOMEFRAG_URL','http://localhost:3000/?test=arena'))
    p.wait_for_function('!!window.homefrag')
    p.evaluate('homefrag.manual=true')
    p.tap('#roomPlay')
    p.wait_for_function('!!window.pipeline')
    # No level floor in view, so the room still opens after a short scan.
    p.evaluate('pipeline.onUpdate()')
    p.wait_for_timeout(1500)
    p.evaluate('pipeline.onUpdate();pipeline.onUpdate()')
    assert '30/30' in p.inner_text('#meters')
    p.tap('#shift')
    p.evaluate('pipeline.onUpdate()')
    assert '29/30' in p.inner_text('#meters'),p.inner_text('#meters')
    p.tap('#reloadAR')
    p.evaluate('pipeline.onUpdate()')
    assert 'Reloading' in p.inner_text('#hint')
    p.evaluate("document.body.classList.add('mirror')")
    assert p.locator('#shift').bounding_box()['x']<150
    p.set_viewport_size({'width':390,'height':844})
    p.wait_for_function("document.body.dataset.turn==='1'")
    p.evaluate('pipeline.onUpdate()')
    assert p.is_visible('#roomView') and p.is_visible('#shift')
    assert not p.evaluate('!!window.stopped')
    assert p.locator('#shift').bounding_box()['y'] < 150
    p.tap('#aimAR')
    assert p.evaluate("document.querySelector('#aimAR').classList.contains('lit')")
    p.tap('#exit')
    p.wait_for_function('window.stopped && document.querySelector("#overlay").hidden')
    assert not errors,errors
    print('Simulated fallback anchor, shots, reload, aim, left hand and rotation passed')
    b.close()
