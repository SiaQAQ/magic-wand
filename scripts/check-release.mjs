import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { mockWebXR } from './test-xr.mjs'

const files = await readdir('dist',{recursive:true})
const textures = files.filter(path=>path.startsWith('textures/') && path.endsWith('.png'))
const base=process.env.VITE_BASE ?? '/'
const origin='http://127.0.0.1:5190'
const samples=files.filter(path=>path.startsWith('audio/') && path.endsWith('.wav'))
assert.equal(textures.length,10)
assert.equal(samples.length,7)
assert.ok(files.includes('audio/SOURCES.txt'))
assert.ok(files.includes('sim/atelier-m2.png'))
assert.ok(files.includes('LICENSE-three.txt'))
for (const name of [...textures,...samples,'audio/SOURCES.txt','sim/atelier-m2.png','mark.svg']) assert.deepEqual(await readFile('dist/'+name),await readFile('public/'+name))
assert.ok(!files.some(s=>/spellbook|\.pem|trace|\.json|\.jpg|\.md|\.map$/.test(s)))
for(const file of files.filter(f=>f.endsWith('.js'))) {
  const bundle=await readFile('dist/'+file,'utf8')
  assert.ok(!/atelierM[12]|lil-gui|M2 · 魔屋苏醒/.test(bundle))
}
const server=spawn(process.execPath,['scripts/vite.mjs','preview','--port','5190'],{stdio:['ignore','pipe','inherit']})
let browser
try {
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('未能启动构建预览')),10000)
    server.stdout.on('data',data=>{
      if(data.toString().includes('5190')) {clearTimeout(timer);resolve()}
    })
    server.once('exit',()=>{clearTimeout(timer);reject(Error('预览服务退出'))})
  })
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const assets=[], errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',req=>{
    const url=new URL(req.url())
    if(url.origin!==origin || !url.pathname.startsWith(base))errors.push(req.url())
    assets.push(url.pathname.slice(base.length))
  })
  page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
  page.on('requestfailed',r=>errors.push(r.url()))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addInitScript(mockWebXR)
  await page.goto(origin+base+'?planes=0&debug&record',{waitUntil:'networkidle'})
  await page.keyboard.press('F2')
  assert.equal(await page.locator('body').innerText(),'')
  assert.equal(await page.locator('.lil-gui').count(),0)
  assert.equal(await page.evaluate(()=>typeof window.atelierM1),'undefined')
  assert.equal(await page.evaluate(()=>typeof window.atelierM2),'undefined')
  for(const name of [...textures, ...samples, 'sim/atelier-m2.png']) assert.ok(assets.includes(name),name+' was not fetched')
  assert.deepEqual(errors,[])
  await page.locator('#xr').click()
  await page.waitForFunction(()=>window.testXR.selectedRate===72,null,{timeout:5000})
  const info=await page.evaluate(()=>window.testXR.requests[0])
  assert.equal(info.mode,'immersive-ar')
  assert.ok(!info.options.optionalFeatures.includes('plane-detection'))
  assert.ok(info.options.optionalFeatures.includes('hand-tracking'))
  await page.evaluate(()=>window.testXR.session.end())
  await page.waitForFunction(()=>!document.querySelector('#xr').hidden,null,{timeout:5000})
  assert.deepEqual(errors,[])
  console.log('✓ M2 '+base+' · all 10 textures, simulator room and 7 audio banks from this base. No failed requests, dev UI or traces. No-scan MR launch passed in mock XR.')
} finally {
  if(browser) await browser.close()
  server.kill('SIGTERM')
}
