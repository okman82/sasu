// 앱이 뜨기 전 지킴이 (CSP script-src 'self' 라 같은 주소 파일로 둔다).
// - 화면 파일을 못 받았거나(배포가 바뀐 직후 · 예전 저장본) 오래 걸리면 검은 화면 대신 안내와 버튼을 보인다.
// - "앱 파일 새로 받기"는 서비스 워커 · 저장본(cache)만 지우고 다시 연다. 키 · 학습 기록(IndexedDB)은 그대로.
// - React 가 그리면 #root 안이 바뀌어 이 안내는 저절로 사라진다.
;(function () {
  var shown = false

  function resetCaches() {
    var jobs = []
    try {
      if ('serviceWorker' in navigator)
        jobs.push(
          navigator.serviceWorker.getRegistrations().then(function (rs) {
            return Promise.all(
              rs.map(function (r) {
                return r.unregister()
              }),
            )
          }),
        )
      if (window.caches)
        jobs.push(
          caches.keys().then(function (ks) {
            return Promise.all(
              ks.map(function (k) {
                return caches.delete(k)
              }),
            )
          }),
        )
    } catch (e) {
      /* 지원하지 않는 브라우저 */
    }
    Promise.all(jobs)
      .catch(function () {})
      .then(function () {
        location.reload()
      })
  }
  window.__sasuResetCaches = resetCaches

  function show(kind) {
    if (window.__sasuBooted || shown) return
    var box = document.getElementById('boot-help')
    if (!box) return
    shown = kind === 'failed'
    var title = document.getElementById('boot-help-title')
    if (title) title.textContent = kind === 'failed' ? '화면 파일을 받지 못했어요' : '여는 데 오래 걸리고 있어요'
    box.hidden = false
    // 로딩 화면이 덮고 있으면 걷어서 안내 · 버튼이 보이게
    if (window.SasuLoader) window.SasuLoader.hide()
  }

  // 화면 파일(스크립트 · 스타일)을 못 받았을 때
  window.addEventListener(
    'error',
    function (e) {
      var t = e && e.target
      if (t && (t.tagName === 'SCRIPT' || t.tagName === 'LINK')) show('failed')
    },
    true,
  )
  // 느린 인터넷: 10초가 지나도 안 뜨면 버튼을 미리 보여 준다 (그사이 뜨면 저절로 사라짐).
  // 로그인해 있던 브라우저는 로그인 확인을 8초까지 기다리므로 그보다 늦게.
  setTimeout(function () {
    show('slow')
  }, 10000)

  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-boot]')
    if (!b) return
    if (b.getAttribute('data-boot') === 'reload') location.reload()
    if (b.getAttribute('data-boot') === 'reset') resetCaches()
  })
})()
