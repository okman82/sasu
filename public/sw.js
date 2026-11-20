// 사수 서비스 워커: 크롬에서 앱 설치를 가능하게 하고, 화면 파일만 저장해 두어 빨리 열리게 한다.
// AI 요청(/api)은 늘 인터넷으로 보낸다. 저장하지 않는다.
// 배포할 때마다 BUILD 가 바뀐다(vite.config.ts 가 빌드 때 채움) → 브라우저가 새 워커를 받고, 예전 저장본은 지운다.
const BUILD = '__BUILD_ID__'
const CACHE = `sasu-${BUILD}`
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  // 저장본 대신 인터넷에서 새로 받아 넣는다 (예전 첫 화면이 섞이지 않게)
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  )
})

// 예전 저장본 지우기 (예전 워커가 마지막 요청으로 다시 만들 수 있어 화면을 열 때마다 한 번 더 본다)
const cleanOld = () => caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('sasu-') && k !== CACHE).map((k) => caches.delete(k))))

self.addEventListener('activate', (event) => {
  event.waitUntil(cleanOld().then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  // 화면 이동: 늘 인터넷의 최신 첫 화면. 인터넷이 끊겼을 때만 저장해 둔 것
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put('/', copy))
            cleanOld()
          }
          return res
        })
        .catch(() => caches.match('/').then((hit) => hit || Response.error())),
    )
    return
  }

  // 이름에 해시가 붙은 파일 · 아이콘: 저장본 먼저 (배포가 바뀌면 이름도 바뀐다)
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE).then((c) => c.put(req, copy))
            }
            return res
          }),
      ),
    )
  }
})
