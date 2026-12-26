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
    p.route('**/xr/xr.js',lambda route:route.fulfill(content_type='application/javascript',body="""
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
    p.goto('http://localhost:3000')
    p.wait_for_function('!!window.homefrag')
    p.evaluate('homefrag.manual=true')
    p.click('#lab')
    p.get_by_text('Try AR drone',exact=True).click()
    p.wait_for_function("document.querySelector('#hint').textContent.startsWith('Aim at')")
    p.tap('#mark')
    p.evaluate('pipeline.onUpdate()')
    assert '30 rounds' in p.inner_text('#hint')
    p.tap('#shift')
    p.evaluate('pipeline.onUpdate()')
    assert '29 rounds' in p.inner_text('#hint'),p.inner_text('#hint')
    p.tap('#reloadAR')
    p.evaluate('pipeline.onUpdate()')
    assert 'Reloading' in p.inner_text('#hint')
    p.tap('#aimAR')
    assert p.inner_text('#aimAR').lower()=='lower'
    p.evaluate("document.body.classList.add('mirror')")
    assert p.locator('#shift').bounding_box()['x']<150
    p.set_viewport_size({'width':390,'height':844})
    p.wait_for_function('window.stopped && document.querySelector("#overlay").hidden')
    assert not errors,errors
    print('Simulated fallback anchor, shots, reload, aim, left hand and rotation passed')
    b.close()
