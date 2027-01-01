import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pickQuest, ensureReverse } from './usb-routing.mjs'

const port = '5173'
const tcp = 'tcp:' + port
const url = 'http://localhost:' + port + '/'
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(),'Library/Android/sdk')
const paths = [process.env.ADB,join(sdk,'platform-tools/adb'),join(process.cwd(),'.local/platform-tools/adb'),
  '/opt/homebrew/bin/adb','/usr/local/bin/adb']
const binary = paths.find(p=>p && existsSync(p)) || 'adb'
const fail = message=>{console.error(message);process.exit(1)}
const adb = (...args)=>{
  try {
    return execFileSync(binary,args,{encoding:'utf8',timeout:15000}).trim()
  } catch(e) {
    if(e.code==='ENOENT')fail('未找到 adb。请安装 Android SDK Platform-Tools，或设置 ADB 为本机 adb 路径。')
    fail(e.stderr || e.message)
  }
}
if (process.argv.includes('--dry-run')) {
  console.log('adb devices -l\nadb -s <Quest> reverse --no-rebind '+tcp+' '+tcp+'\n'+url)
  process.exit(0)
}
const response = await fetch('http://127.0.0.1:'+port+'/',{signal:AbortSignal.timeout(1000),redirect:'error'}).catch(()=>null)
if(response && !(await response.text()).includes('id="atelier"'))fail('电脑的 5173 端口已有其他项目。')
try {
  const serial = pickQuest(adb('devices','-l'),process.env.ANDROID_SERIAL)
  const created = ensureReverse(adb,serial,tcp)
  console.log('在 Quest Browser 打开 '+url)
  if (created) console.log('结束后可用 adb -s '+serial+' reverse --remove '+tcp+' 清理本次转发。')
} catch (error) { fail(error.message) }
if (response) {
  console.log('M2《魔屋苏醒》已运行。')
} else {
  const child = spawn(process.execPath,['scripts/vite.mjs'],{stdio:'inherit'})
  child.once('exit',code=>{process.exitCode=code??0})
}
