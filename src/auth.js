// thinkthink와 같은 Supabase 계정으로 구글 로그인한다. 기기끼리 읽은 자리를 잇는 데만 쓴다.
export const URL_BASE = 'https://zuvifgiiahbypxsvnzvg.supabase.co';
// 공개용 키라 페이지에 두어도 된다. 로그인한 사람은 자기 기록만 reader_sync로 읽고 쓴다.
export const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp1dmlmZ2lpYWhieXB4c3ZuenZnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ4NTMwNDQsImV4cCI6MjEwMDQyOTA0NH0.sVexgnQmy0YRcg3bjq0ThHB8sgPLtn1X3SDDyUbeG18';

export class SignedOutError extends Error {
  name = 'SignedOutError';
}

export const signInUrl = (back) =>
  `${URL_BASE}/auth/v1/authorize?${new URLSearchParams({ provider: 'google', redirect_to: back })}`;

const sessionOf = (reply, now) =>
  ({ accessToken: reply.access_token, refreshToken: reply.refresh_token, expiresAt: now + Number(reply.expires_in) * 1000 });

// 로그인하고 돌아오면 주소의 # 뒤에 토큰이 붙어 온다.
export function sessionFromHash(hash, now = Date.now()) {
  const reply = Object.fromEntries(new URLSearchParams(hash.slice(1)));
  return reply.access_token && reply.refresh_token ? sessionOf(reply, now) : null;
}

// 1분 안에 만료되면 새 토큰을 받는다.
export async function freshSession(session, request = fetch, now = Date.now()) {
  if (session.expiresAt - 60_000 > now) return session;
  const response = await request(`${URL_BASE}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: session.refreshToken }),
  });
  if (response.status === 400 || response.status === 401) throw new SignedOutError('로그인이 풀렸다.');
  if (!response.ok) throw new Error(`로그인을 이어 가지 못했다: ${response.status}`);
  return sessionOf(await response.json(), now);
}
