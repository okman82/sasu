import { Link, useLocation } from 'react-router-dom'
import { useEffect, useState, type JSX } from 'react'
import { Cpu, Gauge, HardDrive, Info, KeyRound, RefreshCw, SlidersHorizontal } from 'lucide-react'
import { USAGE_EVENT, fetchAvailability, thisMonth, type ModelAvailability } from '../lib/ai'
import { isSynced, syncedUsage } from '../lib/usage'
import TopUpNotice from '../components/TopUpNotice'
import { DEFAULT_MONTHLY_LIMIT, getSettings, monthUsageRows, saveSettings } from '../lib/db'
import { CHAT_MODELS, modelInfo } from '../lib/models'
import { MODES } from '../lib/modes'
import KeyPanel from '../components/KeyPanel'
import AccountPanel from '../components/AccountPanel'
import { accountReady, currentMe } from '../lib/account'
import { currentKey } from '../lib/keyring'
import ModelPicker, { MultiplierBadge, statusOf } from '../components/ModelPicker'
import BackupPanel from '../components/BackupPanel'
import InstallPanel from '../components/InstallPanel'
import VersionPanel from '../components/VersionPanel'
import Credits from '../components/Credits'
import SharePanel from '../components/SharePanel'
import ThemePanel from '../components/ThemePanel'
import type { Level, Settings as SettingsT, UsageRecord } from '../lib/types'

const LEVELS: { id: Level; label: string; desc: string }[] = [
  { id: 'beginner', label: '입문', desc: '용어부터 풀어서' },
  { id: 'junior', label: '주니어', desc: '원리 + 실무 이유' },
  { id: 'senior', label: '경력', desc: '내부 동작 · 트레이드오프' },
]

const LIMITS = [500_000, 1_000_000, 2_000_000, 3_000_000]

// "2,056,001" → 2056001
function parseCount(v: string): number | null {
  const n = Number(v.replace(/[,\s]/g, ''))
  return Number.isFinite(n) && n >= 0 && v.trim() !== '' ? Math.round(n) : null
}

// 설정 칸 나누기: 넓은 화면은 왼쪽 메뉴, 휴대폰은 위쪽 가로 탭. 주소 뒤 #usage 처럼 바로 열 수 있다
const SECTIONS = [
  { id: 'general', label: '일반', icon: SlidersHorizontal, desc: '화면 테마와 내 수준 · 공부 목표' },
  { id: 'models', label: 'AI 모델', icon: Cpu, desc: '모드별로 쓸 모델과 Codyssey 모델 목록 · 차감 배수' },
  { id: 'usage', label: '사용량', icon: Gauge, desc: '이번 달 토큰 사용량, 콘솔 숫자로 맞추기, 월 한도' },
  { id: 'account', label: '계정 · 키', icon: KeyRound, desc: '디스코드 계정과 이 기기에 저장한 API 키' },
  { id: 'data', label: '앱 · 데이터', icon: HardDrive, desc: '앱 설치, 백업, 밖으로 나가는 정보, 공유' },
  { id: 'about', label: '정보', icon: Info, desc: '만든 사람과 버전 · 바뀐 점' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']
const isSection = (v: string): v is SectionId => SECTIONS.some((x) => x.id === v)

const STATUS_LABEL = { ok: '사용 가능', locked: '쓸 수 없음', missing: 'Codyssey에 없음', unknown: '확인 전' } as const

export default function Settings() {
  const [s, setS] = useState<SettingsT | null>(null)
  const [rows, setRows] = useState<UsageRecord[]>([])
  const [avail, setAvail] = useState<ModelAvailability | null>(null)
  const [checking, setChecking] = useState(false)
  const [syncInput, setSyncInput] = useState('')

  useEffect(() => {
    getSettings().then(setS)
    monthUsageRows(thisMonth()).then(setRows)
    fetchAvailability().then(setAvail)
  }, [])

  // "/settings#usage" 처럼 오면 그 칸을 연다
  const { hash } = useLocation()
  const active: SectionId = isSection(hash.slice(1)) ? (hash.slice(1) as SectionId) : 'general'

  async function update(patch: Partial<SettingsT>) {
    if (!s) return
    const next = { ...s, ...patch }
    setS(next)
    await saveSettings(next)
  }

  // 콘솔에 보이는 숫자(쉼표 · 공백 허용)를 이번 달 기준점으로
  async function applySync() {
    const value = parseCount(syncInput)
    if (value === null) return
    await update({ usageSync: { month: thisMonth(), value, at: Date.now() } })
    setSyncInput('')
    window.dispatchEvent(new Event(USAGE_EVENT))
  }

  async function recheck() {
    setChecking(true)
    setAvail(await fetchAvailability(true))
    setChecking(false)
  }

  if (!s) return <p className="hint">불러오는 중…</p>

  const month = thisMonth()
  const synced = isSynced(s.usageSync, month)
  const used = syncedUsage(rows, s.usageSync, month)
  const percent = Math.min(100, (used / s.monthlyLimit) * 100)
  const byModel = new Map<string, { charged: number; count: number }>()
  for (const r of rows) {
    const v = byModel.get(r.model) ?? { charged: 0, count: 0 }
    byModel.set(r.model, { charged: v.charged + r.charged, count: v.count + 1 })
  }

  const panels: Record<SectionId, JSX.Element> = {
    general: (
      <>
          <ThemePanel />

          <article className="panel">
            <h2>나에 대해</h2>
            <p className="sub">사수가 설명의 깊이를 맞추는 데 써요.</p>
            <div className="choice-row">
              {LEVELS.map((l) => (
                <button
                  key={l.id}
                  className={s.level === l.id ? 'choice selected' : 'choice'}
                  aria-pressed={s.level === l.id}
                  onClick={() => update({ level: l.id })}
                >
                  {l.label}
                  <span className="choice-desc">{l.desc}</span>
                </button>
              ))}
            </div>
            <label htmlFor="goal">요즘 공부 목표 (선택)</label>
            <textarea
              id="goal"
              rows={2}
              maxLength={300}
              placeholder="예: 백엔드 이직 준비 — 네트워크 · DB · 리눅스 서버 운영을 탄탄하게"
              value={s.goal}
              onChange={(e) => setS({ ...s, goal: e.target.value })}
              onBlur={() => saveSettings(s)}
            />
          </article>
      </>
    ),
    models: (
      <>
          <article className="panel">
            <h2>모드별 AI 모델</h2>
            <p className="sub">모드마다 쓸 Codyssey 모델을 골라요. 대화 화면에서 그 대화만 바꿀 수도 있어요.</p>
            <div className="mode-models">
              {MODES.map((m) => (
                <div key={m.id} className="mode-model-row">
                  <span className="mode-model-name">{m.label}</span>
                  <ModelPicker
                    id={`model-${m.id}`}
                    label={`${m.label} 모델`}
                    value={s.modeModels[m.id] ?? m.defaultModel}
                    recommended={m.defaultModel}
                    onChange={(v) => update({ modeModels: { ...s.modeModels, [m.id]: v } })}
                  />
                </div>
              ))}
            </div>
            <button className="link-button" onClick={() => update({ modeModels: {} })}>
              모두 추천 모델로 되돌리기
            </button>
          </article>

          <article className="panel">
            <div className="row-between">
              <h2>Codyssey 모델 목록</h2>
              <button className="icon-button" onClick={recheck} disabled={checking}>
                <RefreshCw size={14} aria-hidden /> {checking ? '확인 중…' : '다시 확인'}
              </button>
            </div>
            <p className="sub">
              차감 배수 ×0.5면 쓴 토큰의 절반만 한도에서 빠져요.
              {avail && !avail.checked && ' (Codyssey 목록을 받지 못해 허용 목록만 보여요)'}
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>모델</th>
                    <th>배수</th>
                    <th>성격</th>
                    <th>상태</th>
                  </tr>
                </thead>
                <tbody>
                  {CHAT_MODELS.map((m) => {
                    const st = statusOf(m.id, avail)
                    return (
                      <tr key={m.id}>
                        <td>
                          <b>{m.label}</b>
                          <br />
                          <code>{m.id}</code>
                        </td>
                        <td>
                          <MultiplierBadge id={m.id} />
                        </td>
                        <td>{m.note}</td>
                        <td className={`st st-${st}`}>{STATUS_LABEL[st]}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="hint">×1.5 · ×2 모델은 내 한도를 3~4배 빨리 써요. 어려운 질문에만 쓰세요.</p>
          </article>
      </>
    ),
    usage: (
      <>
          <article className="panel" id="usage">
            <h2>이번 달 사용량</h2>
            <div className="progress" aria-label={`월 한도의 ${percent.toFixed(1)}%`}>
              <div style={{ width: `${percent}%` }} />
            </div>
            <p>
              <b>{Math.round(used).toLocaleString()}</b> / {s.monthlyLimit.toLocaleString()} 토큰{' '}
              <span className="hint">({synced ? `콘솔 숫자 ${s.usageSync!.value.toLocaleString()}에 맞춘 뒤 이 기기 사용량을 더한 값` : '이 기기에서 쓴 양 · 차감 배수 반영'})</span>
            </p>
            {percent >= 100 ? (
              <p className="error">이번 달 한도를 다 쓴 것으로 보여요.</p>
            ) : (
              percent >= 80 && <p className="error">한도의 80%를 넘었어요. 빠른 모델(×0.5) 위주로 써 주세요.</p>
            )}

            <div className="usage-sync">
              <label htmlFor="sync">콘솔 숫자로 맞추기</label>
              <p className="hint">
                사수는 Codyssey에서 실제 사용량을 받아 올 수 없어요 (API 키로는 조회 권한이 없고, 사용량은 코디세이 <b>API 콘솔의 사용량 탭</b>에서만 보여요). 다른 기기 ·
                학습 네이토에서 쓴 양까지 맞추려면 사용량 탭의 <b>차감 토큰</b>(모델별 가중치를 반영한 값, 한도 − 잔여 토큰과 같음) 숫자를 넣어 주세요.{' '}
                <a href="https://usr.codyssey.kr/public-api-console" target="_blank" rel="noopener noreferrer">
                  코디세이 API 콘솔 열기
                </a>{' '}
                (로그인 → MY ⚙ → API 키 관리)
              </p>
              <div className="row note-add">
                <input id="sync" inputMode="numeric" placeholder="예: 256,001" value={syncInput} onChange={(e) => setSyncInput(e.target.value)} />
                <button className="small" onClick={applySync} disabled={parseCount(syncInput) === null}>
                  맞추기
                </button>
                {synced && (
                  <button className="small ghost" onClick={() => update({ usageSync: undefined })}>
                    맞춤 해제
                  </button>
                )}
              </div>
            </div>

            <label htmlFor="limit">월 한도</label>
            <select id="limit" value={s.monthlyLimit} onChange={(e) => update({ monthlyLimit: Number(e.target.value), limitChosen: true })}>
              {LIMITS.concat(LIMITS.includes(s.monthlyLimit) ? [] : [s.monthlyLimit]).map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString()} 토큰{n === DEFAULT_MONTHLY_LIMIT ? ' (기본 지급량)' : ''}
                </option>
              ))}
            </select>
            <p className="hint">네이토 API 기본 지급량은 1,000,000토큰이에요. 충전받았다면 늘려 주세요.</p>

            <TopUpNotice compact />

            {byModel.size > 0 && (
              <details className="fold-inline">
                <summary>모델별로 보기 (이 기기)</summary>
                <ul className="usage-list">
                  {[...byModel.entries()]
                    .sort((a, b) => b[1].charged - a[1].charged)
                    .map(([id, v]) => (
                      <li key={id}>
                        {modelInfo(id)?.label ?? id} — {v.count}번 · {Math.round(v.charged).toLocaleString()}토큰
                      </li>
                    ))}
                </ul>
              </details>
            )}
          </article>
      </>
    ),
    account: (
      <>
          <AccountPanel />
          {/* 디스코드 로그인으로 쓰는 중이고 이 기기에 키가 없으면 "이 기기의 키" 칸은 숨긴다 */}
          {!(accountReady() && !currentKey()) && <KeyPanel />}
      </>
    ),
    data: (
      <>
          <InstallPanel />

          <details className="panel fold">
            <summary>백업</summary>
            <div className="fold-body">
              <BackupPanel />
            </div>
          </details>

          <details className="panel fold">
            <summary>무엇이 밖으로 나가나요</summary>
            <div className="fold-body">
              <ul>
                {currentMe().enabled && (
                  <li>
                    <b>디스코드로 로그인한 경우</b>: 디스코드 ID · 이름, 등록한 API 키, (기록 동기화를 켰다면) 대화 · 노트 · 학습 방 · 설정을 사수 서버(Neon, 미국)에
                    사람마다 다른 열쇠로 암호화해 저장해요. 계정을 지우면 바로 모두 지워져요. 자세한 내용은 위 "디스코드 계정"의 개인정보 안내.
                  </li>
                )}
                <li>{currentMe().enabled ? '키만 넣고 쓰거나 기록 동기화를 끈 경우, ' : ''}대화 · 학습 노트 · 설정은 이 브라우저(IndexedDB)에만 저장돼요.</li>
                <li>질문할 때 지시문 · 최근 대화 · 관련 노트가 사수 중계 서버 → Codyssey → 고른 AI 회사(OpenAI · Anthropic · Google)로 가요.</li>
                <li>
                  <b>Codyssey는 모든 호출을 감사 로그로 남기고, 질문 · 답(프롬프트 · 응답)을 콘텐츠 이력으로 저장해 기관 운영자가 볼 수 있어요</b> (Codyssey 공개 API
                  정책). 개인정보 · 비밀값은 질문에 넣지 마세요.
                </li>
                <li>{currentMe().enabled ? '키만 넣고 쓰는 경우, ' : ''}개인 API 키는 이 브라우저에만 암호화해서 두고, 요청할 때만 중계 서버를 거쳐 Codyssey로 가요. 중계 서버는 키를 저장 · 기록하지 않아요.</li>
                <li>중계 서버는 대화 내용을 저장하지 않고 상태 코드 · 모델 이름 · 토큰 수만 기록해요.</li>
                <li>
                  방문 통계(Vercel Web Analytics): 어떤 화면을 봤는지 · 기기 종류 · 나라 정도만 모아요. 쿠키를 쓰지 않고 누구인지 알 수 없으며, 대화 ·
                  키 · 노트는 들어가지 않아요.
                </li>
                <li>첫 화면 방문자 수: 이 브라우저에서 하루 한 번 숫자만 1 올려요. 누구인지(IP · 기기 정보)는 저장하지 않아요.</li>
                <li>API 키 · 비밀번호처럼 보이는 값은 보내기 전에 찾아 알려 줘요.</li>
              </ul>
            </div>
          </details>

          <SharePanel />
      </>
    ),
    about: (
      <>
          <Credits />

          <VersionPanel />
      </>
    ),
  }
  const current = SECTIONS.find((x) => x.id === active)!

  return (
    <section className="settings">
      <h1>설정</h1>
      <p className="sub">
        학습 노트는 <Link to="/materials">학습 자료</Link>에서 보고 고칠 수 있어요.
      </p>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="설정 메뉴">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <Link key={id} to={{ hash: id }} replace className={id === active ? 'settings-tab on' : 'settings-tab'} aria-current={id === active ? 'page' : undefined}>
              <Icon size={16} aria-hidden />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="settings-body" aria-label={current.label} role="region">
          <p className="settings-desc">{current.desc}</p>
          {panels[active]}
        </div>
      </div>
    </section>
  )
}
