import { useState, type FormEvent } from 'react'
import { Download, Trash2, Upload } from 'lucide-react'
import { MIN_PASSWORD, exportBackup, readBackup, restoreBackup } from '../lib/backup'
import { clearAll } from '../lib/db'
import { resetSyncCursor, syncConsent } from '../lib/sync'

type Status = { kind: 'ok' | 'error'; text: string } | null

export default function BackupPanel() {
  const [exportPw, setExportPw] = useState('')
  const [exportPw2, setExportPw2] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [importPw, setImportPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  const run = async (job: () => Promise<string | null>) => {
    setBusy(true)
    setStatus(null)
    try {
      const text = await job()
      if (text) setStatus({ kind: 'ok', text })
    } catch (e) {
      setStatus({ kind: 'error', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  function doExport(e: FormEvent) {
    e.preventDefault()
    run(async () => {
      if (exportPw !== exportPw2) throw new Error('두 번 입력한 백업 암호가 달라요.')
      const r = await exportBackup(exportPw)
      setExportPw('')
      setExportPw2('')
      return `${r.name} 파일로 저장했어요 (대화 ${r.conversations}개). 안전한 곳에 보관해 주세요.`
    })
  }

  function doImport(e: FormEvent) {
    e.preventDefault()
    if (!file) return
    run(async () => {
      const payload = await readBackup(file, importPw)
      const when = new Date(payload.exportedAt).toLocaleString('ko-KR')
      const n = payload.data.conversations.length
      if (!confirm(`${when}에 만든 백업이에요 (대화 ${n}개).\n지금 이 기기의 기록은 모두 지워지고 백업 내용으로 바뀌어요. 가져올까요?`)) return null
      await restoreBackup(payload) // 동기화 중이면 가져온 기록을 서버에도 올린다 (db.replaceAll)
      resetSyncCursor() // 그리고 서버 기록을 다시 받아 합친다
      setImportPw('')
      setFile(null)
      setTimeout(() => window.location.assign('/'), 800)
      return '가져왔어요. 홈 화면으로 이동해요.'
    })
  }

  function doClear() {
    const synced = syncConsent() === 'on'
    if (!confirm('이 기기의 사수 기록(대화, 학습 노트, 사용량, 설정)을 모두 지울까요?')) return
    if (!confirm(synced ? '정말 지울까요? 기록 동기화가 켜져 있어서 서버에 올라간 기록은 다음에 다시 받아와요. (서버 기록까지 지우려면 설정 → 디스코드 계정 → 계정 지우기)' : '정말 지울까요? 백업 파일이 없으면 되돌릴 수 없어요.')) return
    run(async () => {
      await clearAll()
      resetSyncCursor() // 동기화 중이면 서버 기록을 처음부터 다시 받는다
      setTimeout(() => window.location.assign('/'), 800)
      return '모두 지웠어요.'
    })
  }

  return (
    <div className="backup">
      <p className="sub">기록은 이 브라우저에만 있어서, 브라우저 데이터를 지우거나 기기를 바꾸면 사라져요. 가끔 백업 파일로 저장해 두세요.</p>

      <form onSubmit={doExport} className="backup-block">
        <h3>
          <Download aria-hidden size={18} /> 백업 파일로 저장
        </h3>
        <label htmlFor="export-pw">백업 암호 ({MIN_PASSWORD}자 이상)</label>
        <input id="export-pw" type="password" autoComplete="new-password" value={exportPw} onChange={(e) => setExportPw(e.target.value)} />
        <label htmlFor="export-pw2">백업 암호 한 번 더</label>
        <input id="export-pw2" type="password" autoComplete="new-password" value={exportPw2} onChange={(e) => setExportPw2(e.target.value)} />
        <p className="hint">파일은 이 암호로 잠겨요. 암호를 잊으면 아무도 열 수 없어요 (사수도 못 열어요).</p>
        <button type="submit" className="small" disabled={busy || exportPw.length < MIN_PASSWORD}>
          저장하기
        </button>
      </form>

      <form onSubmit={doImport} className="backup-block">
        <h3>
          <Upload aria-hidden size={18} /> 백업 파일 가져오기
        </h3>
        <label htmlFor="import-file">백업 파일</label>
        <input id="import-file" type="file" accept=".json,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <label htmlFor="import-pw">백업 암호</label>
        <input id="import-pw" type="password" autoComplete="off" value={importPw} onChange={(e) => setImportPw(e.target.value)} />
        <p className="hint">가져오면 지금 이 기기의 기록은 백업 내용으로 바뀌어요.</p>
        <button type="submit" className="small secondary" disabled={busy || !file || !importPw}>
          가져오기
        </button>
      </form>

      <div className="backup-block">
        <h3>
          <Trash2 aria-hidden size={18} /> 이 기기의 기록 모두 지우기
        </h3>
        <button className="small danger" onClick={doClear} disabled={busy}>
          모두 지우기
        </button>
      </div>

      {status && <p className={status.kind === 'error' ? 'error' : 'ok-text'}>{status.text}</p>}
    </div>
  )
}
