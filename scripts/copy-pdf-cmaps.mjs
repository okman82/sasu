// pdf.js 의 CJK 문자표(cMap)를 public/pdfjs/cmaps 로 복사한다 (dev · build 전에 자동 실행).
// 한글 PDF 중 일부는 이 표가 있어야 글자를 뽑을 수 있다. 필요한 표만 그때그때 같은 주소에서 받는다.
import { cpSync, existsSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const from = fileURLToPath(new URL('../node_modules/pdfjs-dist/cmaps/', import.meta.url))
const to = fileURLToPath(new URL('../public/pdfjs/cmaps/', import.meta.url))
if (!existsSync(from)) throw new Error('pdfjs-dist 가 설치되지 않았어요 (npm install)')
rmSync(to, { recursive: true, force: true })
cpSync(from, to, { recursive: true })
console.log('pdf.js cMaps copied → public/pdfjs/cmaps')
