-- 사수 v2 DB (Neon Postgres) — 기획서 14-7
-- 서버는 "누구의 · 언제 바뀐" 정보만 평문으로 알고, API 키 · 대화 내용은 암호문(payload)으로만 가진다.
-- 처음 한 번: npm run db:init (functions/.env 의 DATABASE_URL 사용). 여러 번 돌려도 안전하다.

create table if not exists users (
  id               text primary key,
  discord_id       text unique not null,
  name             text,
  avatar           text,
  dek              text not null,          -- 이 사람의 데이터 열쇠 (서버 비밀 열쇠로 잠금)
  roles_checked_at timestamptz,
  created_at       timestamptz not null default now()
);

-- 개인정보 수집 · 이용 안내에 동의한 판과 시각 (2026-11-20 추가)
alter table users add column if not exists privacy_version text;
alter table users add column if not exists privacy_at timestamptz;

create table if not exists sessions (
  id_hash      text primary key,           -- 세션 ID 의 SHA-256 (원래 값은 쿠키에만)
  user_id      text not null references users(id) on delete cascade,
  expires_at   timestamptz not null,
  device       text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);
create index if not exists sessions_user on sessions (user_id);

create table if not exists user_keys (
  user_id     text primary key references users(id) on delete cascade,
  key_ct      text not null,               -- Codyssey API 키 (DEK 로 암호화)
  hint        text,                        -- 끝 4자리 힌트
  verified_at timestamptz not null default now()
);

create sequence if not exists sync_seq;

create table if not exists records (
  user_id    text not null references users(id) on delete cascade,
  kind       text not null,                -- room · conversation · message · note · settings
  id         text not null,
  updated_at bigint not null,              -- 기기가 바꾼 시각 (ms) — 마지막에 바꾼 쪽이 이긴다
  deleted    boolean not null default false,
  payload    text,                         -- 내용 (압축 후 DEK 로 암호화), 지운 항목은 null
  size       integer not null default 0,   -- payload 길이 (사람별 저장 상한 계산용)
  seq        bigint not null default nextval('sync_seq'), -- 서버가 받은 순서 ("이 번호 뒤로 바뀐 것만" 받기)
  primary key (user_id, kind, id)
);
create index if not exists records_user_seq on records (user_id, seq);
