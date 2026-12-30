import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { mockWebXR } from './test-xr.mjs'

const width = 1280, height = 720
const dir = 'test-results/browser'
await mkdir(dir,{recursive:true})
const port = 5189
const base = 'http://127.0.0.1:' + port
const server = spawn(process.execPath,['scripts/vite.mjs','--port',String(port)],{stdio:['ignore','pipe','inherit']})
let browser
const errors = []
const messages = []
const ok = s => { console.log('✓',s); messages.push(s) }
async function openPage(xr=false, noArt=false) {
  const page = await browser.newPage({ viewport:{width,height}, deviceScaleFactor:1 })
  page.on('pageerror', e => { errors.push(String(e)); console.error(e.message) })
  page.on('console', m=>{
    if (m.type()==='error' && !(noArt && m.text().includes('net::ERR_FAILED'))) {
      errors.push(m.text())
      console.error(m.text().slice(0,600))
    }
  })
  if(xr) await page.addInitScript(mockWebXR)
  if(noArt) await page.route('**/textures/**',route=>route.abort())
  // Drive render callbacks at known intervals, while keeping native Chrome
  // WebGL, DOM events, localStorage and Web Audio. No game code is replaced.
  await page.addInitScript(()=>{
    let time = 0, id = 0
    const frames = new Map()
    window.requestAnimationFrame = fn => {frames.set(++id,fn); return id}
    window.cancelAnimationFrame = n=>frames.delete(n)
    window.tick = (n=1, ms=1000/72) => {
      for(let i=0;i<n;++i) {
        time += ms
        const batch=Array.from(frames.entries())
        for(const [j,fn] of batch) if(frames.delete(j)) fn(time)
      }
    }
    const audio = {contexts:0,ticks:0}
    window.testAudio = audio
    const native = window.AudioContext
    if (native) window.AudioContext = class extends native {
      constructor(...args){ super(...args); audio.contexts++; window.testCtx=this }
      createOscillator(){audio.ticks++;return super.createOscillator()}
    }
  })
  const start = async () => {
    await page.goto(base + (xr ? '/?record' : '/'),{ waitUntil:'load' })
    await page.waitForFunction(()=>window.atelierM1!==undefined,null,{polling:30,timeout:6500})
    await tick(2)
    if(!noArt) await page.waitForFunction(()=>window.atelierM1.status().art.length===5,null,{polling:30,timeout:8500})
    await tick(25)
  }
  const tick = (n=1,ms=1000/72)=>page.evaluate(([n,ms])=>window.tick(n,ms),[n,ms])
  const state = ()=>page.evaluate(()=>{
    const s=window.atelierM1.status(), r=s.output
    return {
      events:s.stats.counts, trace:s.trace?.frames.length, mode:s.stats.mode, xr:s.xr, report:s.report,
      frames:s.stats.frames, triangles:s.stats.triangles, calls:s.stats.calls,
      playing:s.playing, recording:s.recording, stage:r?.frame.layout.kind,
      samples:s.samples, grabbed:!r?.wand?.floating, ghost:r?.wand?.hand.predicted, tracked:!!r?.wand,
      muted:s.muted, left:r?.power, heat:r?.pot.heat, frozen:r?.pot.frozen, potClock:r?.pot.clock,
      cal:r?.calibration.active, progress:r?.calibration.progress, offsets:s.offsets,
      gui:!!document.querySelector('.lil-gui.lil-root')?.offsetWidth,
      audio:window.testAudio, audioState:window.testCtx?.state,
    }
  })
  const mouse = (x,y)=>page.mouse.move(x*width,y*height)
  const key = async code=>{await page.keyboard.press(code);await tick()}
  const snap = file=>page.screenshot({path:dir+'/'+file+'.png'})
  const gesture = async (path,steps) => {
    await key('F6')
    await mouse(...path(0))
    await tick(16)
    for(let i=1;i<=steps;i++) {await mouse(...path(i/steps));await tick()}
    await tick(10)
    await key('F6')
    return state()
  }
  await start()
  return {page,tick,state,key,mouse,snap,gesture,start}
}

try {
  await Promise.race([
    new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Vite startup timeout')),15000)
      server.stdout.on('data', data=>{ if(data.toString().includes(String(port))) {clearTimeout(timer);resolve()} })
    }),
    once(server,'exit').then(()=>{throw Error('test server stopped')}),
  ])
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome',headless:true})
  const {page,state,tick,key,snap,mouse,gesture,start} = await openPage()
  assert.equal(await page.locator('body').innerText(),'')
  assert.equal(await page.evaluate(()=>document.querySelector('#atelier').getContext('webgl2').getContextAttributes().alpha),true)
  await tick(60)
  await snap('01-room')
  ok('zero-text scene and five local art maps loaded into WebGL 2')
  await key('F2')
  assert.ok((await state()).gui)
  await snap('02-f2')
  await key('F2')
  assert.ok(!(await state()).gui)
  await page.mouse.click(width/2,height/2)
  await tick(4)
  ok('F2 toggles the developer-only controls')

  const circle = u=>[.5+.124*Math.cos(Math.PI*2*u),.426+.148*Math.sin(Math.PI*2*u)]
  const ring = await gesture(circle,55)
  assert.deepEqual(ring.events,{swirl:1})
  assert.ok(ring.samples>10 && ring.trace>55 && !ring.recording)
  assert.equal(ring.audioState,'running')
  assert.ok(ring.audio.ticks>=6)
  await snap('03-swirl')
  ok('mouse swirl registered once with gold trail and Web Audio')
  const rows = await page.evaluate(()=>window.atelierM1.status().trace)
  await writeFile(dir+'/desktop.json',JSON.stringify(rows))
  await key('F7')
  await tick(50,1000/48)
  assert.equal((await state()).playing,true)
  await tick(12,1000/48)
  assert.deepEqual((await state()).events,{swirl:1})
  await key('F8')
  assert.ok(!(await state()).playing)
  ok('F6 captured raw poses, F7 replay at a different display rate matched, F8 returned to live input')
  await key('F2')
  await page.getByText('播放 12 秒示例',{exact:true}).evaluate(el=>el.click())
  await page.waitForFunction(()=>window.atelierM1.status().playing,null,{polling:35,timeout:3500})
  await tick(158,80)
  const demo = await state()
  assert.deepEqual(demo.events,{swirl:2,press:1,lift:1,raise:1,flick:1,slash:1,hold:1})
  assert.equal(demo.trace,ring.trace)
  await key('F8')
  ok('F2 example replays a 732-frame sequence without overwriting the player trace')
  await key('F2')
  const control = label => page.getByText(label,{exact:true}).evaluate(el=>el.click())
  const save = page.waitForEvent('download',{timeout:5000})
  await control('导出轨迹 JSON')
  const file = await save
  assert.match(file.suggestedFilename(),/^atelier-trace-\d+\.json$/)
  await key('F6')
  await tick(8)
  await key('F6')
  assert.notEqual((await state()).trace, ring.trace)
  const choose = page.waitForEvent('filechooser',{timeout:5000})
  await control('载入轨迹 JSON')
  await (await choose).setFiles(await file.path())
  await page.waitForFunction(n=>window.atelierM1.status().trace.frames.length===n,ring.trace,{polling:25,timeout:3000})
  await control('单帧前进')
  await tick(25)
  assert.equal((await state()).frames,1)
  await control('暂停 / 继续')
  await tick(90)
  assert.deepEqual((await state()).events,{swirl:1})
  await key('F8')
  await key('F2')
  ok('F2 JSON export, import, pause, single stepping and resuming reconstruct the player gesture')
  const plates = []
  for(const name of ['white','dark']) {
    await page.evaluate(color=>document.querySelector('#stage').dataset.backdrop=color,name)
    await key('F7')
    await tick(60)
    plates.push((await snap('04-'+name)).toString('base64'))
    await key('F8')
  }
  const paint = await page.evaluate(async images=>{
    const data=await Promise.all(images.map(async bytes=>{
      const bitmap=await createImageBitmap(await (await fetch('data:image/png;base64,'+bytes)).blob())
      const ctx=new OffscreenCanvas(192,114).getContext('2d',{willReadFrequently:true})
      ctx.drawImage(bitmap,-451,-190)
      bitmap.close()
      return ctx.getImageData(0,0,192,114).data
    }))
    const [white,dark]=data
    let gold=0, solid=0, longest=0, run=0
    for(let i=0;i<white.length;i+=4) {
      if(i%(192*4)===0) run=0
      if(dark[i]>196 && dark[i+1]>108 && dark[i]-dark[i+2]>65 && dark[i]>=dark[i+1]) {
        gold++
        const diff=Math.max(...[0,1,2].map(k=>Math.abs(white[i+k]-dark[i+k])))
        if(diff<=4) {solid++;longest=Math.max(longest,++run);continue}
      }
      run=0
    }
    return {gold, solid, longest}
  },plates)
  console.log('Ribbon ROI',paint)
  assert.ok(paint.gold>2000 && paint.solid/paint.gold>.92 && paint.longest>=30)
  ok('the same replay on white and dark retained an opaque brush core')
  await page.evaluate(()=>delete document.querySelector('#stage').dataset.backdrop)
  await key('F7')
  await tick(95)
  await key('F8')
  await mouse(...circle(0))
  await tick(16)
  for (let turn=0;turn<2;turn++) {
    for (let i=1;i<=55;i++) {await mouse(...circle(i/55));await tick()}
    await tick(24)
  }
  const hot=await state()
  assert.equal(hot.events.swirl,2)
  assert.ok(hot.heat>.72)
  await snap('04-hot')
  await page.keyboard.down('s')
  await tick(22)
  await page.keyboard.up('s')
  assert.ok((await state()).heat<.4)
  ok('two deliberate turns overheat the test cauldron, a left press cools it')
  const stop = await gesture(u=>[.51,.425+.17*u],6)
  assert.deepEqual(stop.events,{flick:1})
  const lift = await gesture(u=>[.495,.603-.391*u],12)
  assert.deepEqual(lift.events,{lift:1})
  await snap('05-lift')
  const sweep = await gesture(u=>[.265+.47*u,.476],9)
  assert.deepEqual(sweep.events,{slash:1})
  await snap('06-slash')
  ok('mouse flick, lift and high-speed swept slash were distinguished')

  await page.keyboard.down('w')
  await tick(33)
  await page.keyboard.up('w')
  assert.ok((await state()).left>0)
  await snap('07-left')
  const warm=(await state()).heat
  await page.keyboard.down('s')
  await tick(50)
  await page.keyboard.up('s')
  const cool = await state()
  assert.ok(cool.heat < warm && cool.events.press===1 && cool.events.raise===1)
  await key('Space')
  const frozen=await state()
  assert.ok(frozen.frozen)
  await tick(105)
  assert.equal((await state()).potClock,frozen.potClock)
  await snap('08-freeze')
  await tick(42)
  assert.ok(!(await state()).frozen)
  ok('W/S changes energy and heat, Space freezes the simulation for two seconds')

  await page.mouse.click(width*.808,height*.126)
  await tick(16)
  assert.ok((await state()).cal)
  await tick(76)
  assert.ok((await state()).cal && (await state()).progress===0)
  await key('Escape')
  assert.ok(!(await state()).cal)
  await mouse(.5,.5)
  await tick(35)
  await key('c')
  await tick(43)
  assert.ok((await state()).progress>0)
  await snap('09-calibrate')
  await tick(60)
  const calibrated=await state()
  assert.equal(calibrated.events.calibrated,1)
  assert.ok(calibrated.offsets.desktop.length===3)
  await start()
  assert.deepEqual((await state()).offsets,calibrated.offsets)
  ok('icon calibration, skip, steady confirmation and localStorage persistence on reload')

  await page.mouse.click(width*.803,height*.44)
  await tick(2)
  assert.equal((await state()).muted,true)
  await page.mouse.click(width*.808,height*.29)
  await tick(2)
  assert.equal((await state()).events.recenter,1)
  ok('audio and reposition icons respond to pointer input')
  await page.close()

  const xr = await openPage(true)
  const inject = data=>xr.page.evaluate(d=>Object.assign(window.testXR,d)&&true,data)
  const enter = async ()=>{
    const box = await xr.page.locator('#xr').boundingBox()
    assert.ok(box)
    await xr.page.mouse.click(box.x+box.width/2,box.y+box.height/2)
    await xr.tick(6)
    return xr.state()
  }
  const end = async ()=>{
    await xr.page.evaluate(()=>window.testXR.session.end())
    await xr.tick(5)
    assert.equal((await xr.state()).xr,false)
  }
  const startMR = await enter()
  assert.ok(startMR.xr && startMR.stage==='fallback' && startMR.mode==='controller / controller')
  assert.equal(await xr.page.evaluate(()=>window.testXR.selectedRate),72)
  assert.equal(await xr.page.evaluate(()=>window.testXR.alpha),true)
  await xr.snap('10-stereo')
  for(let i=1;i<=7;i++){await inject({rightY:1.17-.011*i});await xr.tick()}
  await xr.tick(12)
  assert.equal((await xr.state()).events.flick,1)
  assert.ok(await xr.page.evaluate(()=>window.testXR.pulses.some(a=>a[0]==='right'&&a[2]===25)))
  await inject({table:true})
  await xr.tick(5)
  assert.equal((await xr.state()).stage,'fallback')
  await xr.page.evaluate(()=>{window.testXR.controllerR.gamepad.buttons[5].pressed=true})
  await xr.tick(4)
  assert.equal((await xr.state()).stage,'table')
  await xr.page.evaluate(()=>{window.testXR.controllerR.gamepad.buttons[5].pressed=false})
  ok('mock XR entered transparent stereo, requested 72 Hz, emitted a 25 ms haptic pulse, locked then repositioned on a plane')
  await inject({mode:'mixed'})
  await xr.tick(5)
  assert.equal((await xr.state()).mode,'controller / hand')
  await inject({mode:'hands'})
  await xr.tick(4)
  assert.equal((await xr.state()).mode,'hand / hand')
  await inject({handLost:true})
  await xr.tick(8)
  assert.ok((await xr.state()).ghost)
  await inject({handLost:false,rightX:-0.22})
  await xr.tick(15)
  assert.equal((await xr.state()).ghost,false)
  assert.equal((await xr.state()).events.slash,undefined)
  await inject({fist:true})
  await xr.tick(4)
  assert.ok((await xr.state()).frozen)
  await end()
  const after = await xr.state()
  assert.ok(after.report.hapticRequests >=1 && after.report.predictedFrames.right===8)
  assert.equal(after.report.firstWandMs,0)
  assert.equal(after.report.firstVisibleWandMs,0)
  assert.ok(after.report.firstRibbonMs <= after.report.firstMotionMs + 14)
  assert.ok(after.report.firstWandAudioMs < 3000 && after.report.firstRibbonMs < 3000)
  assert.deepEqual(after.report.layoutKinds,['fallback','table'])
  assert.ok(after.trace>10)
  await writeFile(dir+'/mock-xr.json',await xr.page.evaluate(()=>JSON.stringify(window.atelierM1.status().trace)))
  ok('mock mixed sources, hands, temporary occlusion, held fist and opt-in session export')
  await inject({floor:false,table:false,mode:'none'})
  const local = await enter()
  assert.equal(local.stage,'fallback')
  assert.equal(local.mode,'— / —')
  await end()
  const idleReport = (await xr.state()).report
  assert.equal(idleReport.firstVisibleWandMs,0)
  assert.equal(idleReport.firstWandMs,undefined)
  assert.equal(idleReport.firstRibbonMs,undefined)
  assert.equal(idleReport.firstWandAudioMs,undefined)
  assert.deepEqual(idleReport.events,{})
  ok('second mock session shows a waiting wand without floor space, room scan, tracked input or false casts')
  ok('mock XR distinguishes visual wand, first tracked input, first ribbon geometry and Web Audio cue')
  await inject({mode:'controllers',fist:false,rightX:0,rightY:1.55,table:false})
  await enter()
  const calibrate = async ()=>{
    await xr.page.evaluate(()=>{window.testXR.controllerR.gamepad.buttons[4].pressed=true})
    await xr.tick(2)
    await xr.page.evaluate(()=>{window.testXR.controllerR.gamepad.buttons[4].pressed=false})
    assert.ok((await xr.state()).cal)
  }
  await calibrate()
  await xr.tick(91)
  const saved = await xr.state()
  assert.equal(saved.events.calibrated,1)
  assert.ok(Math.abs(saved.offsets.controller[2]+0.24)<0.001)
  await calibrate()
  await inject({mode:'hands',rightY:1.555})
  await xr.tick(4)
  const switched = await xr.state()
  assert.equal(switched.cal,false)
  assert.equal(switched.events.cancel,1)
  assert.deepEqual(switched.offsets,saved.offsets)
  await end()
  ok('mock XR saves a 24 cm controller tip and cancels recalibration when the input source changes')
  for (const mode of ['hands','controllers']) {
    await inject({mode,fist:false,rightY:1.17,rightX:0,leftY:1.1,floor:true})
    await xr.page.evaluate(()=>{window.testXR.controllerL.gamepad.buttons[0].value=0})
    await enter()
    const spells = await xr.page.evaluate(()=>{
      const test=window.testXR
      const reset=(x,y)=>{
        test.mode==='controllers'?test.controllerR.targetRayMode='gaze':test.handR.targetRayMode='gaze'
        window.tick(13)
        test.handR.targetRayMode=test.controllerR.targetRayMode='tracked-pointer'
        test.rightX=x
        test.rightY=y
        window.tick(6)
      }
      const path=(n,fn)=>{
        const [x,y]=fn(0)
        reset(x,y)
        for(let i=1;i<=n;++i){
          const [px,py]=fn(i/n)
          test.rightX=px
          test.rightY=py
          window.tick()
        }
        window.tick(12)
      }
      path(54,u=>[.115*Math.cos(u*6.283),1.16+.11*Math.sin(u*6.283)])
      path(6,u=>[.01,1.21-.076*u])
      path(11,u=>[.05,1.07+.19*u])
      path(7,u=>[-.265+.53*u,1.175])
      for(let i=0;i<=26;i++){test.leftY=1.1+.2*i/26;window.tick()}
      for(let i=0;i<=30;i++){test.leftY=1.3-.2*i/30;window.tick()}
      if (test.mode==='hands') test.fist=true
      else test.controllerL.gamepad.buttons[0].value=1
      window.tick(3)
      return window.atelierM1.status().stats.counts
    })
    assert.deepEqual(spells,{swirl:1,flick:1,lift:1,slash:1,raise:1,press:1,hold:1})
    await end()
    ok('full right and left gesture set with mock '+mode+' passing through XRFrame')
  }
  await xr.page.close()
  const unavailable = await openPage(false,true)
  const fallback = await unavailable.gesture(circle,55)
  assert.deepEqual(fallback.events,{swirl:1})
  await unavailable.snap('11-procedural')
  await unavailable.page.close()
  ok('art download failure still allows casting with procedural paint')
  assert.deepEqual(errors,[])
  ok('no uncaught page or WebGL shader errors')
  await writeFile(dir+'/browser.json',JSON.stringify({checks:messages,paint,errors},null,2))
} finally {
  if(browser) await browser.close()
  server.kill('SIGTERM')
}
