import { defineConfig, type Plugin } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import pkg from './package.json' with { type: 'json' }

// 개발 중에는 /api 요청을 Functions 에뮬레이터로 넘긴다. 배포(Vercel)에서는 api/[route].js 가 받는다.
const FUNCTIONS_EMULATOR = 'http://127.0.0.1:5011/demo-sasu/asia-northeast3/api'

// 배포마다 서비스 워커 내용이 달라지게 빌드 번호를 넣는다 → 브라우저가 새 워커를 받고 예전 저장본을 지운다
function swBuildId(): Plugin {
  return {
    name: 'sasu-sw-build-id',
    apply: 'build',
    closeBundle() {
      const file = 'dist/sw.js'
      const id = `${pkg.version}-${Date.now().toString(36)}`
      writeFileSync(file, readFileSync(file, 'utf8').replace('__BUILD_ID__', id))
    },
  }
}

export default defineConfig({
  plugins: [react(), swBuildId()],
  // 설정 화면에 보여 줄 버전 (package.json 의 version)
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: {
    port: 5174, // KITA(5173)와 동시에 켤 수 있게
    strictPort: true, // 포트가 바뀌면 키 · 기록 저장소도 바뀌므로, 비어 있지 않으면 다른 번호로 옮기지 않고 멈춘다
    proxy: {
      '/api': {
        target: FUNCTIONS_EMULATOR,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  // 설치한 앱이 쓰는 주소. 항상 4174 (proxy 는 위 server.proxy 를 그대로 쓴다)
  preview: { port: 4174, strictPort: true },
})
