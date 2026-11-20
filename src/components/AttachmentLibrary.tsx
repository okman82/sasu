import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileText, Search } from 'lucide-react'
import { listAllMessages } from '../lib/db'
import { formatSize } from '../lib/attachments'
import { ago } from '../lib/time'
import type { Attachment } from '../lib/types'
import type { ConvItem } from '../lib/workspace'
import Skeleton from './ui/Skeleton'

interface Item extends Attachment {
  key: string
  conversationId: string
  at: number
}

// 학습 자료 → 첨부한 파일: 질문에 붙였던 코드 · 문서(뽑아 둔 글자)를 한곳에서 다시 보기 · 내려받기
export default function AttachmentLibrary({ convs }: { convs: ConvItem[] }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => {
    listAllMessages().then((ms) =>
      setItems(
        ms
          .filter((m) => m.attachments?.length)
          .flatMap((m) => m.attachments!.map((a, i) => ({ ...a, key: `${m.id}-${i}`, conversationId: m.conversationId, at: m.createdAt })))
          .sort((a, b) => b.at - a.at),
      ),
    )
  }, [])
  const list = useMemo(() => {
    const w = q.trim().toLowerCase()
    return (items ?? []).filter((a) => !w || a.name.toLowerCase().includes(w))
  }, [items, q])
  const titleOf = (id: string) => convs.find((c) => c.id === id)?.title ?? '지운 대화'

  function download(a: Item) {
    const url = URL.createObjectURL(new Blob([a.text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    // 문서(PDF · Word · Excel)는 뽑아 둔 글자만 있으므로 .txt 로 받는다
    link.download = /\.(pdf|docx?|xlsx?|pptx?|hwp)$/i.test(a.name) ? `${a.name}.txt` : a.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (!items) return <Skeleton lines={3} />
  if (items.length === 0) return <div className="empty-card">질문에 파일을 붙이면(📎 · 끌어다 놓기) 여기에 모여요.</div>

  return (
    <div className="att-lib">
      <label className="search-field">
        <Search size={16} aria-hidden />
        <span className="sr-only">파일 이름 찾기</span>
        <input type="search" placeholder={`파일 이름 찾기 (${items.length}개)`} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ul className="att-list">
        {list.map((a) => (
          <li key={a.key} className="att-item">
            <details>
              <summary>
                <FileText size={16} aria-hidden />
                <span className="att-name">{a.name}</span>
                <span className="att-meta">
                  {formatSize(a.size)}
                  {a.detail ? ` · ${a.detail}` : ''} · {ago(a.at)}
                </span>
              </summary>
              <pre className="file-view">{a.text.slice(0, 20_000)}</pre>
            </details>
            <div className="att-actions">
              <Link to={`/c/${a.conversationId}`} className="att-conv" title="이 파일을 붙인 대화">
                {titleOf(a.conversationId)}
              </Link>
              <button className="icon-button" onClick={() => download(a)} aria-label={`${a.name} 내려받기`} title="내려받기 (문서는 뽑아 둔 글자만)">
                <Download size={15} aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
