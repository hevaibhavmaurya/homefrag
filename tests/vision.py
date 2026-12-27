"""Test the built, local pose worker on a local fixture passed as argv[1]."""
import base64, sys, os
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader'])
    p=b.new_page()
    p.goto(os.environ.get('HOMEFRAG_URL','http://localhost:3000')+'/manifest.webmanifest')
    fixture=base64.b64encode(Path(sys.argv[1]).read_bytes()).decode()
    worker=next(Path("apps/web/dist/assets").glob("pose.worker-*.js")).name
    res=p.evaluate("""async ([file,data])=>{
      const worker=new Worker('/assets/'+file,{type:'module'})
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
           ctx.drawImage(image,0,0,320,214)
           const pixels=ctx.getImageData(0,0,320,214).data
           worker.postMessage({pixels,w:320,h:214,at:100},[pixels.buffer])
         }else{
           clearTimeout(timer)
           resolve(e.data.poses.map(body=>body.length))
           worker.terminate()
         }
       }
      })
    }""",[worker,fixture])
    print('Pose landmarks per person:',res)
    assert res==[33]
    b.close()
