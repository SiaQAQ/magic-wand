import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { m1Art } from './src/config/art'

export default defineConfig(({ mode }) => {
  const secure = mode === 'quest'
  const server = {
    host: '127.0.0.1',
    port: secure ? 5174 : 5173,
    strictPort: true,
    https: secure ? {
      cert: readFileSync(process.env.QUEST_CERT ?? '.cert/lan.pem'),
      key: readFileSync(process.env.QUEST_KEY ?? '.cert/lan-key.pem'),
    } : undefined,
    fs: {
      deny: ['.env', '.env.*', '**/.{git,cert,local}/**', '**/*.{crt,pem,key,p12}', '**/{references,docs,test-results}/**'],
    },
  }
  return {
    base: process.env.VITE_BASE ?? '/',
    server,
    preview: { ...server, port: 4173 },
    plugins: [{
      name: 'only-m1-assets',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'LICENSE-three.txt', source: readFileSync('node_modules/three/LICENSE') })
        for (const fileName of ['mark.svg', 'sim/atelier.png', ...Object.values(m1Art)]) {
          const file = 'public/' + fileName
          if (existsSync(file)) this.emitFile({ type: 'asset', fileName, source: readFileSync(file) })
        }
      },
    }],
    build: {
      copyPublicDir: false,
      target: 'es2022',
      rollupOptions: { output: {
        manualChunks(id) {
          if (id.endsWith('/three.core.js')) return 'three-core'
          if (id.endsWith('/three.module.js')) return 'three-webgl'
        },
      } },
    },
  }
})
