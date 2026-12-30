import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
await mkdir('test-results',{recursive:true})
const browser = await chromium.launch({channel:'chrome',headless:true})
try {
 const [file = 'view', type = 'still', width='1366', height='768'] = process.argv.slice(2)
 const page=await browser.newPage({viewport:{width:+width,height:+height}, deviceScaleFactor:1})
 page.on('console',m=>{if(['error','warning'].includes(m.type())) console.log(m.text().slice(0,2000))})
 page.on('pageerror',e=>console.log(e))
 await page.goto('http://127.0.0.1:5173',{waitUntil:'load'})
 await page.waitForFunction(()=>window.atelierM1?.status().stats.frames>8,null,{timeout:5500})
 const state=()=>page.evaluate(()=>{
    let {stats,output,samples}=window.atelierM1.status()
    return {events:stats.counts,art:window.atelierM1.status().art,frames:stats.frames,calls:stats.calls,triangles:stats.triangles,fps:stats.fps,samples,hover:output?.hover}
  })
 const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>r(true))))
 const mouse=(x,y)=>page.mouse.move(x*width,y*height)
 if (['swirl','white','dark'].includes(type)) {
   if(type!=='swirl') await page.evaluate(t=>document.querySelector('#stage').dataset.backdrop=t,type)
   await mouse(.62,.44)
   for(let i=0;i<8;i++) await frame()
   for(let i=0;i<36;i++){
     let a=i/35*2*Math.PI
     await mouse(.5+.12*Math.cos(a),.44+.157*Math.sin(a))
     await frame()
   }
 } else if (type==='lift') {
   await mouse(.49,.59)
   for(let i=0;i<15;i++) await frame()
   for(let i=0;i<9;i++){await mouse(.49,.59-.047*i);await frame()}
   for(let i=0;i<10;i++) await frame()
 } else if (type==='debug') {await page.keyboard.press('F2')}
 else if(type==='hold'){await page.keyboard.press('Space');await page.waitForTimeout(300)}
 else if(type==='cal'){await page.keyboard.press('c');await page.waitForTimeout(430)}
 else if(type==='left'){await page.keyboard.down('w');await page.waitForTimeout(380)}
 else await page.waitForTimeout(650)
 console.log(await state())
 await page.screenshot({path:'test-results/'+file+'.png',timeout:6500})
} finally { await browser.close() }
