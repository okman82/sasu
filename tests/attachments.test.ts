import { describe, expect, it } from 'vitest'
import { MAX_FILE_BYTES, composeContent, decodeText, fenceFor, isSensitiveName, langOf, readAttachment } from '../src/lib/attachments'
import { buildMessages } from '../src/lib/prompt'
import { roomMarkdown } from '../src/lib/exportMd'
import { findSecrets } from '../src/lib/secrets'
import type { Attachment } from '../src/lib/types'

const file = (name: string, content: string | Uint8Array) => new File([content as BlobPart], name)

describe('파일 읽기', () => {
  it('코드 파일을 글자로 읽고 언어를 알아낸다', async () => {
    const r = await readAttachment(file('app.py', 'print("안녕")\n'))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.attachment).toMatchObject({ name: 'app.py', lang: 'python', text: 'print("안녕")\n' })
      expect(r.sensitive).toBe(false)
    }
  })

  it('윈도우 한글(EUC-KR) 로그도 읽는다', async () => {
    const euckr = new Uint8Array([0xbe, 0xc8, 0xb3, 0xe7, 0x0a]) // "안녕\n" (EUC-KR: 안=BEC8, 녕=B3E7)
    expect(decodeText(euckr)).toBe('안녕\n')
    const r = await readAttachment(file('server.log', euckr))
    expect(r.ok && r.attachment.text).toBe('안녕\n')
  })

  it('이미지 · PDF · 압축 · 바이너리는 알맞은 까닭과 함께 거절한다', async () => {
    const png = await readAttachment(file('err.png', 'x'))
    expect(!png.ok && png.reason).toContain('이미지')
    const pdf = await readAttachment(file('doc.pdf', 'x'))
    expect(!pdf.ok && pdf.reason).toContain('PDF')
    const zip = await readAttachment(file('a.zip', 'x'))
    expect(zip.ok).toBe(false)
    const bin = await readAttachment(file('data.dat', new Uint8Array([65, 0, 66])))
    expect(!bin.ok && bin.reason).toContain('바이너리')
  })

  it('너무 큰 파일은 거절한다', async () => {
    const big = await readAttachment(file('big.txt', 'a'.repeat(MAX_FILE_BYTES + 1)))
    expect(!big.ok && big.reason).toContain('너무 커요')
  })

  it('.env · 키 파일은 비밀 파일로 표시한다', async () => {
    for (const n of ['.env', '.env.local', 'id_rsa', 'server.pem', 'credentials.json']) expect(isSensitiveName(n), n).toBe(true)
    for (const n of ['app.py', 'env.md', 'README.md']) expect(isSensitiveName(n), n).toBe(false)
    const r = await readAttachment(file('.env', 'DB_PASSWORD=hunter2hunter2\n'))
    expect(r.ok && r.sensitive).toBe(true)
  })

  it('언어 이름', () => {
    expect(langOf('Dockerfile')).toBe('dockerfile')
    expect(langOf('nginx.conf')).toBe('nginx')
    expect(langOf('notes.txt')).toBe('')
    expect(langOf('main.tsx')).toBe('tsx')
  })
})

const att = (text: string, name = 'a.md'): Attachment => ({ name, size: text.length, text, lang: langOf(name) })

describe('AI 에 보내는 모양', () => {
  it('질문 뒤에 파일 이름과 코드 블록을 붙인다', () => {
    const c = composeContent('왜 에러가 나?', [att('x = 1\n', 'main.py')])
    expect(c).toBe('왜 에러가 나?\n\n📎 파일: main.py\n```python\nx = 1\n```')
  })

  it('파일 안에 ``` 가 있어도 코드 블록이 깨지지 않게 더 긴 울타리를 쓴다', () => {
    expect(fenceFor('```js\ncode\n```')).toBe('````')
    expect(fenceFor('plain')).toBe('```')
  })

  it('파일 속 비밀값도 보내기 전에 찾는다', () => {
    const hits = findSecrets(composeContent('봐 줘', [att('OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz123456\n', '.env')]))
    expect(hits.length).toBeGreaterThan(0)
  })

  it('긴 파일은 그 질문에서만 전부 보내고, 다음 질문부터는 앞부분만 보낸다', () => {
    const long = composeContent('이 로그 봐 줘', [att('줄\n'.repeat(10_000), 'big.log')])
    const settings = { level: 'junior' as const, goal: '' }
    const first = buildMessages('debug', settings, [], [{ role: 'user', content: long }])
    expect(first.at(-1)!.content).toBe(long)
    const later = buildMessages('debug', settings, [], [
      { role: 'user', content: long },
      { role: 'assistant', content: '답' },
      { role: 'user', content: '다음 질문' },
    ])
    expect(later[1].content.length).toBeLessThan(8_100)
  })
})

describe('README.md 에 첨부파일 포함', () => {
  it('내 질문 아래에 파일 이름 · 크기 · 내용이 들어간다', () => {
    const md = roomMarkdown({
      room: { id: 'r', subject: '리눅스 · 서버', unit: 'Nginx', goal: '', defaultMode: 'debug', createdAt: 0, updatedAt: 0 },
      notes: [],
      conversations: [
        {
          conv: { id: 'c', roomId: 'r', title: '502 에러', mode: 'debug', createdAt: 0, updatedAt: 0 },
          messages: [
            { id: 'm', conversationId: 'c', role: 'user', content: '왜 502 야?', attachments: [att('upstream timed out\n', 'error.log')], createdAt: 1 },
          ],
        },
      ],
    })
    expect(md).toContain('**📎 error.log**')
    expect(md).toContain('upstream timed out')
  })
})
