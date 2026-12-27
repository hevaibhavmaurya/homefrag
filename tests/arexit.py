"""Leave solo AR against a simulated WebXR phone that treats a late anchor delete as Chrome does."""
import os
from playwright.sync_api import sync_playwright
MOCK="""(()=>{
class Rigid{
  constructor(p={}){
    this.position={x:p.x||0,y:p.y||0,z:p.z||0,w:1}
    this.orientation={x:0,y:0,z:0,w:1}
    this.matrix=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,this.position.x,this.position.y,this.position.z,1])
  }
  get inverse(){return new Rigid({x:-this.position.x,y:-this.position.y,z:-this.position.z})}
}
window.XRRigidTransform=Rigid
window.XRWebGLBinding=undefined
window.XRWebGLLayer=class{
  constructor(){Object.assign(this,{framebuffer:null,framebufferWidth:844,framebufferHeight:390,ignoreDepthValues:true})}
  getViewport(){return{x:0,y:0,width:844,height:390}}
}
WebGL2RenderingContext.prototype.makeXRCompatible=async()=>{}
window.xr={anchors:0,lateDeletes:0,sessions:[]}
const projection=new Float32Array([1,0,0,0,0,2,0,0,0,0,-1,-1,0,0,-.2,0])
class Session extends EventTarget{
  visibilityState='visible';renderState={};inputSources=[];enabledFeatures=['anchors']
  environmentBlendMode='alpha-blend';interactionMode='screen-space';open=true
  updateRenderState(s){Object.assign(this.renderState,s)}
  async requestReferenceSpace(){return new EventTarget}
  async requestHitTestSource(){return{}}
  requestAnimationFrame(f){return requestAnimationFrame(t=>this.open&&f(t,this.frame()))}
  cancelAnimationFrame(i){cancelAnimationFrame(i)}
  frame(){
    const eye=new Rigid,floor=new Rigid({y:-1.45,z:-2}),session=this
    return{session,getPose:()=>({transform:floor}),
      getViewerPose:()=>({transform:eye,emulatedPosition:false,views:[{eye:'none',projectionMatrix:projection,transform:eye}]}),
      getHitTestResults:()=>[{getPose:()=>({transform:floor})}],
      createAnchor:async()=>(xr.anchors++,{anchorSpace:{},delete(){session.open||xr.lateDeletes++}})}
  }
  // Chrome closes its services first and tells the page afterwards.
  close(){this.open=false;setTimeout(()=>{this.visibilityState='hidden';this.dispatchEvent(new Event('end'))},150)}
  async end(){
    if(!this.open)throw new DOMException('XRSession has already ended.','InvalidStateError')
    this.close()
  }
}
Object.defineProperty(navigator,'xr',{value:{isSessionSupported:async()=>true,
  requestSession:async()=>{const s=new Session;xr.sessions.push(s);return s}}})
})()"""
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    p=b.new_page(viewport={'width':844,'height':390},has_touch=True)
    p.set_default_timeout(30000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('crash',lambda _:errors.append('page crashed'))
    p.add_init_script(MOCK)
    p.goto(os.getenv('HOMEFRAG_URL','http://localhost:3000'))
    def play(n):
        p.tap('#roomPlay')
        p.wait_for_function(f'xr.anchors==={n}')
        p.wait_for_function("!document.querySelector('#meters').hidden")
    def left():
        p.wait_for_function("document.querySelector('#overlay').hidden")
        p.wait_for_timeout(800)
        assert p.evaluate('xr.lateDeletes')==0,'an anchor was deleted after AR closed'
        assert p.is_visible('#roomPlay') and not p.is_visible('#cameraError'),p.inner_text('#cameraError')
        assert not errors,errors
    play(1)
    p.tap('#shift')
    # A second impatient tap must be harmless too.
    p.evaluate("document.querySelector('#exit').click();document.querySelector('#exit').click()")
    left()
    play(2)
    p.evaluate('xr.sessions.at(-1).close()')
    left()
    play(3)
    p.tap('#exit')
    left()
    # Leaving before setup finishes is not an error.
    p.evaluate("document.querySelector('#roomPlay').click()")
    p.wait_for_function('xr.sessions.length===4')
    p.evaluate("document.querySelector('#exit').click()")
    left()
    print('Solo AR exit, repeat taps, phone-ended AR, replay and early exit passed')
    b.close()
