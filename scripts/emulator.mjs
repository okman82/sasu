// Functions 에뮬레이터를 켠다.
// 이 PC 에서는 함수 정의 불러오기가 기본 10초 제한을 넘겨 실패할 때가 있어 60초로 늘린다 (S0 확인).
import { spawn } from 'node:child_process'

spawn('npx', ['firebase', 'emulators:start', '--only', 'functions', '--project', 'demo-sasu'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, FUNCTIONS_DISCOVERY_TIMEOUT: '60' },
})
