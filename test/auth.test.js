import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshSession, sessionFromHash, signInUrl } from '../src/auth.js';

test('구글 로그인 뒤 이 주소로 돌아오게 한다', () => {
  const url = new URL(signInUrl('https://reader.juniq.im/'));
  assert.equal(url.origin + url.pathname, 'https://zuvifgiiahbypxsvnzvg.supabase.co/auth/v1/authorize');
  assert.equal(url.searchParams.get('provider'), 'google');
  assert.equal(url.searchParams.get('redirect_to'), 'https://reader.juniq.im/');
});

test('돌아온 주소의 # 뒤에서 로그인 정보를 꺼낸다', () => {
  const hash = '#access_token=AAA&expires_at=1&expires_in=3600&refresh_token=RRR&token_type=bearer&type=';
  assert.deepEqual(sessionFromHash(hash, 1000), { accessToken: 'AAA', refreshToken: 'RRR', expiresAt: 1000 + 3600 * 1000 });
  assert.equal(sessionFromHash('', 1000), null);
  assert.equal(sessionFromHash('#error=access_denied', 1000), null);
});

test('만료가 가깝지 않으면 그대로 쓰고, 가까우면 새로 받는다', async () => {
  const session = { accessToken: 'old', refreshToken: 'R1', expiresAt: 100_000 };
  const unused = async () => assert.fail('새로 받을 필요가 없다');
  assert.equal(await freshSession(session, unused, 0), session);

  const calls = [];
  const renew = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({ access_token: 'new', refresh_token: 'R2', expires_in: 3600 }));
  };
  assert.deepEqual(await freshSession(session, renew, 90_000), { accessToken: 'new', refreshToken: 'R2', expiresAt: 90_000 + 3600 * 1000 });
  assert.match(calls[0].url, /\/auth\/v1\/token\?grant_type=refresh_token$/);
  assert.deepEqual(calls[0].body, { refresh_token: 'R1' });
});

test('새로 받지 못하면 로그아웃된 것으로, 인터넷이 없으면 그냥 실패로 본다', async () => {
  const session = { accessToken: 'old', refreshToken: 'R1', expiresAt: 0 };
  const reply = (status) => async () => new Response('{}', { status });
  await assert.rejects(freshSession(session, reply(400), 1), { name: 'SignedOutError' });
  await assert.rejects(freshSession(session, reply(503), 1), (error) => error.name !== 'SignedOutError');
});
