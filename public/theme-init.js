// 화면을 그리기 전에 테마를 정한다 (다크 모드에서 흰 화면이 번쩍이지 않게).
// 같은 주소의 파일이라 보안 정책(CSP script-src 'self')을 바꾸지 않는다. src/lib/theme.ts 와 같은 규칙.
;(function () {
  var pref = 'system'
  try {
    pref = localStorage.getItem('sasu-theme') || 'system'
  } catch (e) {
    /* 저장소가 막혀도 시스템을 따른다 */
  }
  var dark = pref === 'dark' || (pref === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light')
  var meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', dark ? '#121821' : '#2a3a4d')
})()
