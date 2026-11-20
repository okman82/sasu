// 가벼운 코드 색칠 (P3): 라이브러리 없이 주석 · 문자열 · 숫자 · 예약어 · 함수 이름만 나눈다.
// 정확한 문법 분석이 아니라 읽기 쉽게 하는 정도. 글자는 하나도 바꾸지 않는다 (합치면 원문 그대로).
export type TokenKind = 'com' | 'str' | 'num' | 'kw' | 'fn' | ''
export interface Token {
  kind: TokenKind
  text: string
}

type Family = 'c' | 'py' | 'sh' | 'sql' | 'yaml' | 'none'

const FAMILY: Record<string, Family> = {
  js: 'c', javascript: 'c', jsx: 'c', ts: 'c', typescript: 'c', tsx: 'c', json: 'c', java: 'c', c: 'c', cpp: 'c', 'c++': 'c', cs: 'c', csharp: 'c', go: 'c', rust: 'c', rs: 'c', kotlin: 'c', kt: 'c', swift: 'c', php: 'c', dart: 'c', scala: 'c', css: 'c', scss: 'c',
  py: 'py', python: 'py', rb: 'py', ruby: 'py',
  sh: 'sh', bash: 'sh', shell: 'sh', zsh: 'sh', console: 'sh', powershell: 'sh', ps1: 'sh', dockerfile: 'sh', docker: 'sh', nginx: 'sh', conf: 'sh', ini: 'sh', toml: 'sh', makefile: 'sh',
  sql: 'sql', mysql: 'sql', postgres: 'sql', postgresql: 'sql', sqlite: 'sql',
  yaml: 'yaml', yml: 'yaml',
}

const KEYWORDS: Record<Family, Set<string>> = {
  c: new Set(
    'abstract async await boolean break case catch char class const continue default delete do double else enum export extends false final finally float for from func function go if implements import in instanceof int interface let long match mod namespace new nil null package private protected pub public readonly return self short static struct super switch this throw throws true try type typeof undefined use var void while with yield fn impl mut where defer chan map range select fun val override'.split(
      ' ',
    ),
  ),
  py: new Set('and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return self True try while with yield print end do then module require puts nil'.split(' ')),
  sh: new Set('if then else elif fi for in do done while until case esac function return local export echo exit sudo cd ls cat grep awk sed chmod chown mkdir rm cp mv docker git npm npx curl systemctl apt yum source set unset FROM RUN CMD COPY WORKDIR ENV EXPOSE ENTRYPOINT ARG server listen location proxy_pass root'.split(' ')),
  sql: new Set(
    'select from where and or not insert into values update set delete create table drop alter add primary key foreign references join left right inner outer on group by order having limit offset as distinct index view union all null is in like between case when then else end count sum avg min max default unique exists begin commit rollback'.split(' '),
  ),
  yaml: new Set('true false null yes no on off'.split(' ')),
  none: new Set(),
}

const PATTERNS: Record<Family, RegExp> = {
  c: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b|\b0x[\da-f]+\b)|([A-Za-z_$][\w$]*)/gi,
  py: /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_][\w]*)/g,
  sh: /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w-]*)/g,
  sql: /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:''|[^'])*'|"[^"]*")|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w]*)/g,
  yaml: /(#[^\n]*)|("(?:\\.|[^"\\\n])*"|'[^'\n]*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w-]*)/g,
  none: /$^/g,
}

export function tokenize(code: string, lang = ''): Token[] {
  const family = FAMILY[lang.toLowerCase()] ?? 'none'
  if (family === 'none' || code.length > 60_000) return [{ kind: '', text: code }]
  const re = new RegExp(PATTERNS[family].source, PATTERNS[family].flags)
  const words = KEYWORDS[family]
  const out: Token[] = []
  let last = 0
  const push = (kind: TokenKind, text: string) => {
    if (!text) return
    const prev = out.at(-1)
    if (prev && prev.kind === kind) prev.text += text
    else out.push({ kind, text })
  }
  for (let m = re.exec(code); m; m = re.exec(code)) {
    if (m[0] === '') {
      re.lastIndex++
      continue
    }
    push('', code.slice(last, m.index))
    if (m[1]) push('com', m[0])
    else if (m[2]) push('str', m[0])
    else if (m[3]) push('num', m[0])
    else {
      const w = m[0]
      const isKw = family === 'sql' ? words.has(w.toLowerCase()) : words.has(w)
      push(isKw ? 'kw' : code[re.lastIndex] === '(' ? 'fn' : '', w)
    }
    last = re.lastIndex
  }
  push('', code.slice(last))
  return out
}
