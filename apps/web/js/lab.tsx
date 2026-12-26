import {createRoot} from 'react-dom/client'
import {useState} from 'react'
import {create} from 'zustand'
import {io} from 'socket.io-client'
import './menu.css'

const el=(id:string)=>document.getElementById(id)!
const panel=el('panel') as HTMLDialogElement
const useLab=create(()=>({code:'',count:0,step:0,error:'',ar:false,busy:false}))
const update=useLab.setState
const socket=io({autoConnect:false,reconnection:false,timeout:5000})
socket.on('state',({code,count,step})=>update({code,count,step,busy:false,error:''}))
socket.on('disconnect',()=>update({code:'',count:0,busy:false,error:'Disconnected. Pair again.'}))
socket.on('connect_error',()=>update({busy:false,error:'Pairing server unavailable. Local preview only.'}))
socket.on('denied',()=>update({busy:false,error:'Room missing or full. Check the code.'}))
function pair(code:string){
  update({busy:true,error:''})
  if(socket.connected) socket.emit('pair',code)
  else {socket.off('connect'); socket.once('connect',()=>socket.emit('pair',code));socket.connect()}
}
function move(){
  const {code,step}=useLab.getState()
  if(code) socket.emit('move')
  else update({step:(step+1)%5})
}
useLab.subscribe(({step})=>el('box').style.translate=(step-2)*18+'px')
el('lab').onclick=async()=>{
  panel.showModal()
  update({ar:!!await navigator.xr?.isSessionSupported('immersive-ar').catch(()=>false)})
}
panel.onclose=()=>{socket.disconnect();update({code:'',count:0,step:0,busy:false,error:''})}
function Controls(){
 const [input,set]=useState('')
 const {code,count,step,error,ar,busy}=useLab()
 return <>
 <div className="flex flex-wrap gap-2">{ar?'WebXR available':'Screen preview · WebXR unavailable'} · {step*10} cm</div>
 <p id="status">{error || (code?code+'  ·  '+count+'/2 connected':'Create a room or join with four letters.')}</p>
 {!code&&<div className="flex gap-2"><button disabled={busy} onClick={()=>pair('')}>Host</button>
 <input aria-label="Room code" value={input} maxLength={4} placeholder="CODE" onChange={e=>set(e.target.value.toUpperCase().replace(/[^A-Z]/g,''))}/>
 <button disabled={busy||input.length!==4} onClick={()=>pair(input)}>Join</button></div>}
 <button onClick={move}>{step===4?'Reset cube':'Move cube +10 cm'}</button>{' '}
 {ar&&<button onClick={()=>startXR().catch(()=>update({error:'AR needs hit testing and screen overlay support. Check permissions.'}))}>Start AR</button>}
 <p>In AR, mark the same two points on a flat table in order, at least 40 cm apart. The cube starts on A and moves toward B.</p>
 <button onClick={()=>panel.close()}>Back</button></>
}
createRoot(el('controls')).render(<Controls/>)

import * as T from 'three'
async function startXR(){
 const overlay=el('overlay'),hint=el('hint'),mark=el('mark')
 const session=await navigator.xr!.requestSession('immersive-ar',{requiredFeatures:['hit-test','dom-overlay'],optionalFeatures:['camera-access','depth-sensing'],depthSensing:{usagePreference:['cpu-optimized'],dataFormatPreference:['luminance-alpha','float32']},domOverlay:{root:overlay}})
 const renderer=new T.WebGLRenderer({alpha:true})
 const scene=new T.Scene(),cam=new T.PerspectiveCamera()
 const cube=new T.Mesh(new T.BoxGeometry(.12,.12,.12),new T.MeshNormalMaterial())
 const ring=new T.Mesh(new T.RingGeometry(.025,.034,32),new T.MeshBasicMaterial({color:0xffcc22,side:T.DoubleSide}))
 ring.rotation.x=-Math.PI/2
 scene.add(cube,ring)
 let a:T.Vector3|undefined,axis:T.Vector3|undefined,ready=false
 const reset=()=>{a=axis=undefined;ready=false;cube.visible=false;mark.textContent='Mark A'}
 reset()
 overlay.hidden=false
 session.addEventListener('end',()=>{
  overlay.hidden=true;renderer.setAnimationLoop(null)
  for(const obj of [cube,ring]){obj.geometry.dispose();obj.material.dispose()}
  renderer.dispose();renderer.forceContextLoss()
 })
 try{
  renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local')
  await renderer.xr.setSession(session)
  const space=renderer.xr.getReferenceSpace()!
  space.addEventListener('reset',reset)
  const viewer=await session.requestReferenceSpace('viewer')
  const source=await session.requestHitTestSource!({space:viewer})
  if(!source) throw Error('No surface detection')
  el('exit').onclick=()=>session.end()
  el('shift').onclick=move
  mark.onclick=()=>{
    if(axis){reset();return}
    if(!ready)return
    if(!a){a=ring.position.clone();mark.textContent='Mark B';return}
    const delta=ring.position.clone().sub(a)
    if(Math.abs(delta.y)>.08||delta.setY(0).length()<.4)return
    axis=delta.normalize();mark.textContent='Reset'
  }
  let previous=0, frames=0, fps=0
  renderer.setAnimationLoop((now,frame)=>{
   if(!frame)return
   const pose=frame.getViewerPose(space)
   const hit=pose&&!axis?frame.getHitTestResults(source)[0]?.getPose(space):null
   ready=ring.visible=!!hit
   if(hit)ring.position.setFromMatrixPosition(ring.matrix.fromArray(hit.transform.matrix))
   cube.visible=!!(pose&&a&&axis)
   const {step,count}=useLab.getState()
   if(axis&&a){cube.position.copy(a).addScaledVector(axis,step*.1);cube.position.y+=.06}
   frames++
   if(now-previous>500){
    fps=Math.round(frames*1000/(now-previous));frames=0;previous=now
    const camera=pose?.views[0] as (XRView & {camera?:unknown})|undefined
    hint.textContent=(!pose?'Tracking lost':axis?step*10+' cm · '+count+' linked':!hit?'Scan a flat surface':a?'B ≥ 40 cm away, same height':'Aim ring at A')+' · '+fps+' FPS · camera '+(camera?.camera?'available':'unavailable')+' '
   }
   renderer.render(scene,cam)
  })
 }catch(err){await session.end();throw err}
}
