import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import pkg from './package.json' with { type: 'json' }

// 개발 중에는 /api 요청을 Functions 에뮬레이터로 넘긴다. 배포(Vercel)에서는 api/[route].js 가 받는다.
const FUNCTIONS_EMULATOR = 'http://127.0.0.1:5011/demo-sasu/asia-northeast3/api'

export default defineConfig({
  plugins: [react()],
  // 설정 화면에 보여 줄 버전 (package.json 의 version)
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: {
    port: 5174, // KITA(5173)와 동시에 켤 수 있게
    proxy: {
      '/api': {
        target: FUNCTIONS_EMULATOR,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
