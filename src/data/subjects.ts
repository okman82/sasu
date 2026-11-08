// 방 만들기에서 고를 수 있는 과목과 단원 예시 (기획서 4-1 트랙). 직접 입력도 된다.
export const SUBJECTS: { name: string; units: string[] }[] = [
  { name: 'CS 기초', units: ['자료구조', '알고리즘', '시간 복잡도', '컴퓨터 구조 (CPU · 메모리 · 캐시)', '비트와 수 표현'] },
  { name: '운영체제', units: ['프로세스와 스레드', 'CPU 스케줄링', '동기화와 교착 상태', '메모리 관리 · 가상 메모리', '파일 시스템', '시스템 콜'] },
  { name: '네트워크', units: ['OSI 7계층 · TCP/IP', 'TCP와 UDP', 'DNS', 'HTTP · HTTPS · TLS', '로드밸런서 · 프록시', 'CDN · 캐시'] },
  { name: '리눅스 · 서버', units: ['셸과 기본 명령', '권한과 사용자', 'systemd · 서비스 관리', '로그 보기', '디스크 · 메모리 · CPU 진단', 'Nginx', 'SSH · 방화벽'] },
  { name: '데이터베이스', units: ['SQL 기본', '인덱스', '트랜잭션 · 격리 수준', '정규화', '복제 · 백업', 'Redis 캐시'] },
  { name: '백엔드 개발', units: ['REST API 설계', '인증 (세션 · JWT · OAuth)', '동시성', '테스트', '디자인 패턴', '에러 처리 · 로깅'] },
  { name: '클라우드 · DevOps', units: ['Docker', 'CI/CD', 'Vercel · 서버리스', 'Firebase', '모니터링 · 알림', 'IaC'] },
  { name: '보안', units: ['OWASP Top 10', '비밀값 관리', '암호화 기초', 'CSP · 보안 헤더', '인증 보안'] },
  { name: '언어 · 프레임워크', units: ['TypeScript', 'React', 'Node.js', 'Python', 'Java · Spring'] },
]

export function unitsOf(subject: string) {
  return SUBJECTS.find((s) => s.name === subject)?.units ?? []
}
