import { useMemo, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { parseBlocks, parseInline, type Block } from '../lib/markdown'
import { tokenize } from '../lib/highlight'

function InlineText({ text }: { text: string }) {
  const parts = parseInline(text)
  return (
    <>
      {parts.map((p, i) => {
        if (p.type === 'code') return <code key={i}>{p.text}</code>
        if (p.type === 'bold') return <strong key={i}>{p.text}</strong>
        if (p.type === 'italic') return <em key={i}>{p.text}</em>
        if (p.type === 'link')
          return (
            <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">
              {p.text}
            </a>
          )
        // 문단 안 줄바꿈은 그대로 살린다
        return p.text.split('\n').flatMap((seg, j) => (j ? [<br key={`${i}-${j}`} />, seg] : [seg]))
      })}
    </>
  )
}

function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const tokens = useMemo(() => tokenize(text, lang), [text, lang])
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* 복사가 막힌 브라우저 */
    }
  }
  return (
    <div className="codeblock">
      <div className="codeblock-head">
        <span>{lang || 'code'}</span>
        <button className="icon-button" onClick={copy} aria-label="코드 복사">
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          {copied ? '복사됨' : '복사'}
        </button>
      </div>
      <pre>
        <code>{tokens.map((t, i) => (t.kind ? <span key={i} className={`tok-${t.kind}`}>{t.text}</span> : t.text))}</code>
      </pre>
    </div>
  )
}

function renderBlock(b: Block, i: number): ReactNode {
  switch (b.type) {
    case 'code':
      return <CodeBlock key={i} lang={b.lang} text={b.text} />
    case 'heading': {
      const Tag = (['h3', 'h3', 'h4', 'h5'] as const)[b.level]
      return (
        <Tag key={i}>
          <InlineText text={b.text} />
        </Tag>
      )
    }
    case 'list': {
      const Tag = b.ordered ? 'ol' : 'ul'
      return (
        <Tag key={i}>
          {b.items.map((it, j) => (
            <li key={j}>
              <InlineText text={it} />
            </li>
          ))}
        </Tag>
      )
    }
    case 'quote':
      return (
        <blockquote key={i}>
          <InlineText text={b.text} />
        </blockquote>
      )
    case 'table':
      return (
        <div key={i} className="table-wrap">
          <table>
            <thead>
              <tr>
                {b.head.map((c, j) => (
                  <th key={j}>
                    <InlineText text={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, j) => (
                <tr key={j}>
                  {r.map((c, k) => (
                    <td key={k}>
                      <InlineText text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'hr':
      return <hr key={i} />
    case 'details':
      return (
        <details key={i} className="md-details">
          <summary>
            <InlineText text={b.summary} />
          </summary>
          {b.blocks.map(renderBlock)}
        </details>
      )
    case 'para':
      return (
        <p key={i}>
          <InlineText text={b.text} />
        </p>
      )
  }
}

export default function Markdown({ text }: { text: string }) {
  return <div className="md">{parseBlocks(text).map(renderBlock)}</div>
}
