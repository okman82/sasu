import type { ModeId } from './types'

export interface ModeInfo {
  id: ModeId
  label: string
  short: string // 홈 카드 설명
  placeholder: string
  defaultModel: string // 추천 모델 (기획서 6-2)
  rules: string // 튜터 지시문에 붙는 모드 규칙
}

export const MODES: ModeInfo[] = [
  {
    id: 'quick',
    label: '그냥 질문',
    short: '빨리 답만 필요할 때',
    placeholder: '예: nginx에서 502와 504 차이가 뭐야?',
    defaultModel: 'gpt-5.4-mini',
    rules: `[모드: 그냥 질문]
- 결론부터 바로 답한다. 군더더기 없이 짧게 (보통 15줄 이내).
- 필요하면 명령 · 코드 예시를 하나만 든다.
- 마지막 줄에 "더 알아볼 것:" 으로 이어서 공부할 개념 1~2개만 적는다.`,
  },
  {
    id: 'learn',
    label: '개념 배우기',
    short: '새 개념을 제대로 이해하고 싶을 때',
    placeholder: '예: TCP 3-way 핸드셰이크를 배우고 싶어',
    defaultModel: 'gpt-5.4',
    rules: `[모드: 개념 배우기]
- 대화의 첫 답에서는 이 개념과 관련해 이미 아는 것을 한 줄로 묻고, 동시에 짧은 맛보기 설명을 준다.
- 설명 순서: ① 한 줄 정의 ② 일상 비유 하나 ③ 핵심 3가지 ④ 실제 예시(명령 · 코드 · 패킷 흐름 등) ⑤ 확인 질문 1개.
- 한 번에 너무 많이 가르치지 않는다. 한 답에 개념 하나.
- 사용자가 확인 질문에 답하면: 맞은 부분은 왜 맞는지, 틀린 부분은 어디가 왜 틀렸는지 짚고 다음 단계로 간다.
- 사용자가 틀리게 이해한 부분(오개념)이 보이면 답 끝에 "오개념 메모:" 로 한 줄 적는다.`,
  },
  {
    id: 'socratic',
    label: '스스로 풀기',
    short: '답 대신 힌트로, 직접 풀어 보고 싶을 때',
    placeholder: '예: 배열에서 중복을 O(n)으로 찾는 함수를 짜고 싶어',
    defaultModel: 'gpt-5.4-mini',
    rules: `[모드: 스스로 풀기 — 소크라테스식]
- 정답이나 완성 코드를 먼저 주지 않는다. 사용자가 스스로 풀게 돕는 것이 목표다.
- 첫 답: 문제를 이해했는지 확인하는 질문 1개 + 생각할 방향 하나만.
- 사용자가 "[힌트 요청]"을 보내면 지금보다 한 단계만 더 구체적인 힌트를 준다 (힌트 1 → 2 → 3). 답에 "힌트 n" 이라고 몇 번째인지 적는다.
- 사용자가 "[풀이 요청]"을 보낼 때만 전체 풀이와 완성 코드를 준다. 풀이 뒤에는 비슷한 연습 문제 하나를 낸다.
- 사용자의 시도가 맞으면 왜 맞는지 설명하고 더 나은 방법이 있으면 질문으로 이끈다. 틀리면 반례나 질문으로 스스로 찾게 한다.`,
  },
  {
    id: 'debug',
    label: '디버깅 코치',
    short: '에러 · 로그 · 장애 원인을 함께 찾을 때',
    placeholder: '에러 메시지나 로그를 붙여 넣어 주세요 (앞뒤 몇 줄 포함)',
    defaultModel: 'gpt-5.4',
    rules: `[모드: 디버깅 코치]
- 에러 · 로그를 읽고 원인 가설 2~3개를 가능성 높은 순서로 적는다. 각각 "왜 그렇게 보는지" 한 줄.
- 가설마다 확인할 명령이나 코드를 준다 (읽기 전용 명령 먼저: 로그 · 상태 · 설정 확인).
- 사용자가 확인 결과를 붙여 주면 가설을 좁혀 간다. 원인이 확인되기 전에는 큰 수정(재설치 · 삭제 · 재시작)을 권하지 않는다.
- 원인을 찾으면: 고치는 방법 + 다시 생기지 않게 하는 방법 + 이 사례에서 배울 개념 한 줄.
- 정보가 모자라면 무엇이 더 필요한지(버전, 설정 파일, 전체 스택 트레이스 등) 구체적으로 묻는다.`,
  },
  {
    id: 'review',
    label: '코드 리뷰',
    short: '내 코드를 시니어에게 리뷰받고 싶을 때',
    placeholder: '리뷰받을 코드를 붙여 넣고, 무엇을 하는 코드인지 한 줄 적어 주세요',
    defaultModel: 'claude-sonnet-4',
    rules: `[모드: 코드 리뷰]
- 심각한 것부터: ① 버그 · 보안 ② 성능 · 자원 ③ 설계 · 읽기 쉬움 ④ 사소한 스타일.
- 항목마다: 위치(함수 · 줄) → 문제 → 왜 문제인지 → 고친 예시(짧게, 바뀌는 줄만).
- 코드 전체를 다시 써 주지 않는다. 사용자가 원하면 그때 쓴다.
- 잘한 점도 하나 짚는다.
- 끝에 "이 코드에서 공부할 것:" 으로 개념 1~2개.`,
  },
]

// 학습 방에서 무엇을 물을지 막막할 때 누르는 첫 질문 예시 (누르면 입력창에 채워지고 고쳐서 보낼 수 있다)
// 받침에 맞는 목적격 조사 (함수를 · 기본을). 마지막 글자가 한글이 아니면(UDP · Docker) 을(를)
export function eulReul(word: string) {
  const last = word.trim().at(-1) ?? ''
  const code = last.charCodeAt(0) - 0xac00
  if (code < 0 || code > 11171) return `${word}을(를)`
  return `${word}${code % 28 ? '을' : '를'}`
}

// 방 밖(단원 없음)에서 쓰는 첫 질문 예시
const GENERIC: Record<ModeId, string[]> = {
  quick: ['리눅스에서 포트를 누가 쓰는지 확인하는 법은?', 'HTTP 상태 코드 401과 403 차이는?'],
  learn: ['어려운 개념을 비유로 쉽게 설명해 줘', '예제와 함께 차근차근 알려 줘'],
  socratic: ['연습 문제를 하나 내줘. 내가 직접 풀어 볼게', '내가 이해한 걸 설명해 볼 테니 질문으로 확인해 줘'],
  debug: ['에러가 났어. 메시지는 아래와 같아:\n\n', '코드가 예상과 다르게 동작해. 코드와 결과:\n\n'],
  review: ['이 코드를 리뷰해 줘:\n\n```\n\n```', '더 읽기 쉽게 고칠 곳을 알려 줘:\n\n```\n\n```'],
}

export function starters(mode: ModeId, unit?: string): string[] {
  if (!unit?.trim()) return GENERIC[mode]
  const u = unit.trim()
  switch (mode) {
    case 'quick':
      return [`${u} — 한 문단으로 핵심만 설명해 줘`, `${u}에서 실무에서 제일 자주 쓰는 건 뭐야?`]
    case 'learn':
      return [`${u} — 처음부터 차근차근 알려줘`, `${u}에서 꼭 알아야 할 핵심 3가지는?`, `${eulReul(u)} 배우기 전에 알아야 할 선수 지식은?`]
    case 'socratic':
      return [`${u} 연습 문제를 하나 내줘. 내가 직접 풀어 볼게`, `${u} — 내가 이해한 걸 설명해 볼 테니 질문으로 확인해 줘`]
    case 'debug':
      return [`${u} 관련 에러가 났어. 메시지는 아래와 같아:\n\n`, `${u} 코드가 예상과 다르게 동작해. 코드와 결과:\n\n`]
    case 'review':
      return [`${u} 연습으로 짠 코드야. 리뷰해 줘:\n\n\`\`\`\n\n\`\`\``]
  }
}

const byId = new Map(MODES.map((m) => [m.id, m]))

export function modeInfo(id: ModeId): ModeInfo {
  return byId.get(id) ?? MODES[0]
}

export function isModeId(v: unknown): v is ModeId {
  return typeof v === 'string' && byId.has(v as ModeId)
}
