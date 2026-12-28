"""Test the built, local pose worker on a local fixture passed as argv[1]."""
import base64, sys, os, hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader'])
    p=b.new_page()
    p.goto(os.environ.get('HOMEFRAG_URL','http://localhost:3000')+'/manifest.webmanifest')
    fixture=base64.b64encode(Path(sys.argv[1]).read_bytes()).decode()
    worker=next(Path("apps/web/dist/assets").glob("pose.worker-*.js")).name
    def run(offset):
        return p.evaluate("""async ([file,data,offset])=>{
      const worker=new Worker('/assets/'+file,{type:'module',name:'silhouette'})
      const c=document.createElement('canvas')
      c.width=320;c.height=214
      const ctx=c.getContext('2d')
      return new Promise((resolve,reject)=>{
       const timer=setTimeout(()=>reject('worker timeout'),30000)
       worker.onerror=e=>reject(e.message)
       worker.onmessage=async e=>{
         if(e.data.progress!==undefined)return
         if(e.data.error){reject('model unavailable');return}
         if(e.data.ready){
           const image=new Image()
           image.src='data:image/jpeg;base64,'+data
           await image.decode()
           ctx.drawImage(image,offset,0,320,214)
           const pixels=ctx.getImageData(0,0,320,214).data
           worker.postMessage({pixels,w:320,h:214,at:100},[pixels.buffer])
         }else{
           clearTimeout(timer)
           resolve([e.data.poses.map(body=>body.length),e.data.foreground])
           worker.terminate()
         }
       }
      })
    }""",[worker,fixture,offset])
    landmarks, foreground = run(0)
    print('Pose landmarks per person:', landmarks)
    assert landmarks == [33]
    assert len(foreground) == 1 and 0 <= foreground[0] <= 1
    # Only the standard public pose fixture has known reticle labels.
    if hashlib.sha1(Path(sys.argv[1]).read_bytes()).hexdigest() == '756cb7ddf7fbc03172d12c1c8d9791a8637e87b4':
        assert foreground[0] > 0.85
        for offset in (-65, 65):
            landmarks, foreground = run(offset)
            assert landmarks == [33] and foreground[0] < 0.15
        print('Silhouette distinguishes centre body from both background positions')
    b.close()
