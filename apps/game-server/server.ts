import {createServer} from 'node:http'
import {randomInt} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {Server} from 'socket.io'
import {z} from 'zod'

const types:Record<string,string>={'.txt':'text/plain','.js':'text/javascript','.html':'text/html','.css':'text/css','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.png':'image/png'}
const server=createServer(async(req,res)=>{
 const path=new URL(req.url||'/','http://localhost').pathname
 const name=path==='/'?'index.html':path.slice(1)
 const type=types[extname(name)]
 if(!type||!/^([\w-]+\/)?[\w.-]+$/.test(name)){res.writeHead(404).end();return}
 try{
  const bytes=await readFile(new URL('../web/dist/'+name,import.meta.url))
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'}).end(bytes)
 }catch{res.writeHead(404).end()}
})
const io=new Server(server,{maxHttpBufferSize:1024})
const rooms=new Map<string,number>()
const codeSchema=z.string().regex(/^(?:[A-Z]{4})?$/)
function generate(){
 let code=''
 do{code=Array.from({length:4},()=>String.fromCharCode(65+randomInt(26))).join('')}while(rooms.has(code))
 return code
}
io.on('connection',socket=>{
 let code='',last=0
 const size=(id:string)=>io.sockets.adapter.rooms.get(id)?.size||0
 function sync(){io.to(code).emit('state',{code,count:size(code),step:rooms.get(code)})}
 socket.on('pair',(input:unknown)=>{
  const parsed=codeSchema.safeParse(input)
  if(code||!parsed.success||rooms.size>=5000||parsed.data&&(!rooms.has(parsed.data)||size(parsed.data)>=2)){socket.emit('denied');return}
  code=parsed.data||generate()
  if(!parsed.data) rooms.set(code,0)
  socket.join(code)
  sync()
 })
 socket.on('move',()=>{
  if(!code||Date.now()-last<100)return
  last=Date.now()
  rooms.set(code,((rooms.get(code)??0)+1)%5)
  sync()
 })
 socket.on('disconnect',()=>{if(!code)return;if(!size(code))rooms.delete(code);else sync()})
})
server.listen(Number(process.env.PORT||3000))
