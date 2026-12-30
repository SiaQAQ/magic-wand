// Capture the real desktop renderer and its procedural test audio with the
// same mouse/keyboard events as a player. Never access a camera or microphone.
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'

const out = 'test-results/playtest'
await mkdir(out,{recursive:true})
const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome',headless:true})
try {
  const page = await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
  page.on('console',m=>{if(m.type()==='error') console.error(m.text())})
  page.on('pageerror',err=>console.error(err.message))
  await page.addInitScript(()=>{
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect=function(node,...args){
      if(node===this.context.destination && !window.mixOut) {
        window.mixOut=this.context.createMediaStreamDestination()
        connect.call(this,window.mixOut)
      }
      return connect.call(this,node,...args)
    }
  })
  await page.goto('http://127.0.0.1:5173/')
  await page.waitForFunction(()=>window.atelierM1?.status().art.length===5 && window.atelierM1.status().stats.frames>45)
  await page.mouse.click(787,273)
  await page.waitForTimeout(600)
  const setup=await page.evaluate(async () => {
    const source = document.querySelector('#atelier')
    const room = new Image()
    room.src='/sim/atelier.png'
    await room.decode()
    const composite=document.createElement('canvas')
    composite.width=source.width
    composite.height=source.height
    const W=composite.width, H=composite.height
    const ctx = composite.getContext('2d',{alpha:false})
    const shade=ctx.createRadialGradient(0.5,0.53,0.251,0.5,0.53,0.745)
    shade.addColorStop(0,'rgba(35,20,19,0)')
    shade.addColorStop(.59,'rgba(35,20,19,0.14)')
    shade.addColorStop(1,'rgba(16,13,26,0.43)')
    const stream=composite.captureStream(60)
    if(window.mixOut)stream.addTrack(window.mixOut.stream.getAudioTracks()[0])
    const mimeType=['video/mp4;codecs=avc1.42002a,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus']
      .find(x=>MediaRecorder.isTypeSupported(x))
    const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:8000000,audioBitsPerSecond:128000})
    const chunks=[]
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
    const active=new Set()
    function command(code,pressed){
      if(pressed&&!active.has(code)){active.add(code);key(code,true)}
      if(!pressed&&active.has(code)){active.delete(code);key(code,false)}
    }
    function pos(t){
      const blend=(v)=>0.5-0.5*Math.cos(Math.PI*Math.min(1,Math.max(0,v)))
      const circle=(a)=>[.5+.115*Math.cos(a*2*Math.PI),.38+.112*Math.sin(a*2*Math.PI)]
      if(t<.78)return circle(0)
      if(t<1.88)return circle((t-.78)/1.1)
      if(t<2.22)return circle(0)
      if(t<3.24)return circle((t-2.22)/1.02)
      const points=[[3.24,.615,.38],[3.73,.63,.409],[4.59,.523,.577],[4.81,.487,.201],
        [5.54,.487,.201],[6.62,.454,.346],[6.715,.48,.494],[7.12,.48,.494],
        [8.14,.271,.469],[8.358,.719,.418],[8.88,.719,.418],[9.67,.624,.39],
        [10.82,.624,.39],[11.68,.64,.322]]
      for(let i=1;i<points.length;i++){
        const [t0,x,y]=points[i-1],[t1,a,b]=points[i]
        if(t<=t1){const u=blend((t-t0)/(t1-t0));return [x+(a-x)*u,y+(b-y)*u]}
      }
      return points.at(-1).slice(1)
    }
    const show=t=>{
      const [x,y]=pos(t)
      source.dispatchEvent(new PointerEvent('pointermove',{clientX:x*W,clientY:y*H}))
      command('KeyS',t>4.03&&t<4.4)
      command('KeyW',t>5.04&&t<5.53)
      command('Space',t>9.15&&t<9.43)
      ctx.drawImage(room,0,0,W,H)
      ctx.save()
      ctx.scale(W,H)
      ctx.fillStyle=shade
      ctx.fillRect(0,0,1,1)
      ctx.restore()
      ctx.drawImage(source,0,0,W,H)
    }
    window.capture=()=>new Promise((resolve,reject)=>{
      recorder.onstop=()=>{
        window.clip = new Blob(chunks,{type:mimeType})
        const {trace,stats}=window.atelierM1.status()
        window.replay=JSON.stringify(trace)
        resolve({n:window.clip.size,frames:trace.frames.length,stats:stats.summary()})
      }
      recorder.onerror=e=>reject(Error(e.error.message))
      let start
      function draw(now){
        if(!start) {
          start=now
          key('F6',true)
          key('F6',false)
          recorder.start(500)
        }
        const t=(now-start)/1000
        show(t)
        if(t<12.2)requestAnimationFrame(draw)
        else{
          key('F6',true)
          key('F6',false)
          recorder.stop()
        }
      }
      requestAnimationFrame(draw)
    })
    return {mimeType,audio:stream.getAudioTracks().length,W,H}
  })
  console.log(setup)
  const result=await page.evaluate(()=>window.capture())
  console.log(result)
  const path=out+'/M1-desktop.'+(setup.mimeType.startsWith('video/mp4')?'mp4':'webm')
  const parts=[]
  for(let offset=0;offset<result.n;offset+=512*1024) {
    const piece=await page.evaluate(async start=>{
      const bytes=new Uint8Array(await window.clip.slice(start,start+512*1024).arrayBuffer())
      let binary=''
      for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384))
      return btoa(binary)
    },offset)
    parts.push(Buffer.from(piece,'base64'))
  }
  await writeFile(path,Buffer.concat(parts))
  await writeFile(out+'/M1-desktop.json',await page.evaluate(()=>window.replay))
  await writeFile(out+'/stats.json',JSON.stringify(result,null,2))
  console.log(path)
} finally { await browser.close() }
