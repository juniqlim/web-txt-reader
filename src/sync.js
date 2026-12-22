// 기기끼리 읽은 자리를 잇는다. 책 내용과 제목은 보내지 않고, 책 내용의 SHA-256과 글자 위치만 보낸다.
// 받는 곳은 thinkthink와 같은 Supabase의 reader_sync 함수다(db/schema.sql).
import { KEY, SignedOutError, URL_BASE } from './auth.js';

export async function bookId(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// mine이 있으면 저장도 한다. 다른 기기까지 합쳐 가장 최근에 읽은 자리를 돌려준다.
export async function syncPosition(token, book, mine, request = fetch, options = {}) {
  const response = await request(`${URL_BASE}/rest/v1/rpc/reader_sync`, {
    method: 'POST',
    headers: { apikey: KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ book, ...(mine && { letter: mine.letter, read_at: new Date(mine.readAt).toISOString() }) }),
    ...options,
  });
  if (response.status === 401 || response.status === 403) throw new SignedOutError('로그인이 풀렸다.');
  if (!response.ok) throw new Error(`읽은 자리를 잇지 못했다: ${response.status}`);
  const [latest] = await response.json();
  return latest ? { letter: latest.latest_letter, readAt: Date.parse(latest.latest_read_at) } : null;
}

// here는 이 기기에서 마지막으로 읽은 시각과 지금 쪽의 글자 범위 [start, end)다.
export const shouldOffer = (latest, here) =>
  Boolean(latest) && latest.readAt > here.readAt && (latest.letter < here.start || latest.letter >= here.end);
