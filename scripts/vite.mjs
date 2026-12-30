import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The app-embedded macOS CUA runtime uses library validation and cannot
// load Rollup's native addon. Prefer ordinary Node in this case only.
const candidates = ['/opt/homebrew/bin/node', '/usr/local/bin/node',
  join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node')]
const node = process.execPath.includes('/cua_node/') ? candidates.find(path => existsSync(path)) : process.execPath
if (!node) throw Error('需要可以加载 Rollup 的标准 Node.js 22.12+')
const root = fileURLToPath(new URL('../', import.meta.url))
const vite = join(root, 'node_modules/vite/bin/vite.js')
const child = spawn(node, [vite, ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
child.on('exit', (code, signal) => process.exit(code ?? (signal === 'SIGINT' ? 0 : 1)))
child.on('error', error => { console.error(error.message); process.exitCode = 1 })
