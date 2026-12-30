import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { mockWebXR } from './test-xr.mjs'

const files = await readdir('dist',{recursive:true})
const textures = files.filter(path=>path.startsWith('textures/') && path.endsWith('.png'))
assert.equal(textures.length,5)
assert.ok(files.includes('LICENSE-three.txt'))
for (const name of textures) assert.deepEqual(await readFile('dist/'+name),await readFile('public/'+name))
assert.ok(!files.some(s=>/portrait|wizard|cobalt|spellbook|\.pem|desktop-trace|\.json/.test(s)))
for(const file of files.filter(f=>f.endsWith('.js'))) {
  const bundle=await readFile('dist/'+file,'utf8')
  assert.ok(!/atelierM1|lil-gui|M1 · 魔杖工作台/.test(bundle))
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
    assert.equal(new URL(req.url()).origin,'http://127.0.0.1:5190')
    if(req.url().includes('/textures/'))assets.push(req.url())
  })
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addInitScript(mockWebXR)
  await page.goto('http://127.0.0.1:5190/?planes=0&debug&record',{waitUntil:'networkidle'})
  await page.keyboard.press('F2')
  assert.equal(await page.locator('body').innerText(),'')
  assert.equal(await page.locator('.lil-gui').count(),0)
  assert.equal(await page.evaluate(()=>typeof window.atelierM1),'undefined')
  assert.equal(assets.length,5)
  await page.locator('#xr').click()
  await page.waitForFunction(()=>window.testXR.selectedRate===72,null,{timeout:5000})
  const info=await page.evaluate(()=>window.testXR.requests[0])
  assert.equal(info.mode,'immersive-ar')
  assert.ok(!info.options.optionalFeatures.includes('plane-detection'))
  assert.ok(info.options.optionalFeatures.includes('hand-tracking'))
  await page.evaluate(()=>window.testXR.session.end())
  await page.waitForFunction(()=>!document.querySelector('#xr').hidden,null,{timeout:5000})
  assert.deepEqual(errors,[])
  console.log('✓ Release loads only local M1 assets, contains no developer UI or traces, and can launch mock MR without a plane request')
} finally {
  if(browser) await browser.close()
  server.kill('SIGTERM')
}
