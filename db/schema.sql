-- 기기끼리 읽은 자리를 잇는 테이블. thinkthink 와 같은 Supabase 에 두고, 같은 구글 로그인을 쓴다.
-- 책 내용과 제목은 담지 않는다. book 은 책 내용의 SHA-256 이다.
drop function if exists public.reader_sync(text, text, integer, timestamptz); -- 연결 코드를 쓰던 때
drop table if exists public.reader_positions;

create table if not exists public.reader_progress (
  user_id uuid not null references auth.users on delete cascade,
  book text not null check (book ~ '^[0-9a-f]{64}$'),
  letter integer not null check (letter >= 0), -- 책 처음부터 센 글자 수
  read_at timestamptz not null,
  primary key (user_id, book)
);

-- 브라우저는 테이블을 직접 만지지 못하고, 로그인한 사람이 아래 함수로 자기 기록만 읽고 쓴다.
alter table public.reader_progress enable row level security;
revoke all on public.reader_progress from public, anon, authenticated;

-- 더 최근에 읽은 자리면 저장하고, 가장 최근 자리를 돌려준다. letter 없이 부르면 읽기만 한다.
create or replace function public.reader_sync(book text, letter integer default null, read_at timestamptz default null)
returns table (latest_letter integer, latest_read_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  if letter is not null and read_at is not null then
    insert into public.reader_progress as saved
      values (me, book, letter, least(read_at, now())) -- 시계가 빠른 기기가 계속 이기지 않게 한다.
      on conflict on constraint reader_progress_pkey do update
        set letter = excluded.letter, read_at = excluded.read_at
        where excluded.read_at > saved.read_at;
  end if;
  return query select p.letter, p.read_at from public.reader_progress p where p.user_id = me and p.book = reader_sync.book;
end $$;

revoke all on function public.reader_sync from public, anon;
grant execute on function public.reader_sync to authenticated;
