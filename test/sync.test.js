import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookId, normalizeCode, shouldOffer, syncPosition } from '../src/sync.js';

test('연결 코드는 대소문자, 띄어쓰기, 줄표가 달라도 같다', () => {
  assert.equal(normalizeCode(' FK5R-ms6e ajx2–7grw\n'), 'fk5rms6eajx27grw');
});

test('같은 내용의 책은 기기가 달라도 같은 이름을 갖는다', async () => {
  const id = await bookId(new TextEncoder().encode('a'));
  assert.equal(id, 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb');
});

test('다른 기기에서 더 나중에 읽었고 지금 쪽 밖이면 이어 읽기를 권한다', () => {
  const here = { readAt: 1000, start: 100, end: 200 };
  assert.equal(shouldOffer({ letter: 500, readAt: 2000 }, here), true);
  assert.equal(shouldOffer({ letter: 50, readAt: 2000 }, here), true);
  assert.equal(shouldOffer({ letter: 500, readAt: 900 }, here), false); // 여기서 더 나중에 읽었다.
  assert.equal(shouldOffer({ letter: 150, readAt: 2000 }, here), false); // 이미 그 쪽이다.
  assert.equal(shouldOffer(null, here), false);
});

test('읽은 자리를 보내고 가장 최근 자리를 받는다', async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, ...options, body: JSON.parse(options.body) });
    return new Response(JSON.stringify([{ latest_letter: 7, latest_read_at: '2026-12-22T00:00:00+00:00' }]));
  };
  const latest = await syncPosition('code', 'b'.repeat(64), { letter: 5, readAt: Date.UTC(2026, 11, 21) }, fakeFetch);
  assert.deepEqual(latest, { letter: 7, readAt: Date.UTC(2026, 11, 22) });
  assert.match(calls[0].url, /\/rest\/v1\/rpc\/reader_sync$/);
  assert.deepEqual(calls[0].body, { code: 'code', book: 'b'.repeat(64), letter: 5, read_at: '2026-12-21T00:00:00.000Z' });
});

test('아직 기록이 없으면 없음을, 코드가 틀리면 그렇다고 알린다', async () => {
  const reply = (status, body) => async () => new Response(JSON.stringify(body), { status });
  assert.equal(await syncPosition('code', 'b'.repeat(64), null, reply(200, [])), null);
  await assert.rejects(syncPosition('nope', 'b'.repeat(64), null, reply(403, { code: '28000' })), { name: 'WrongCodeError' });
  await assert.rejects(syncPosition('code', 'b'.repeat(64), null, reply(500, {})), /500/);
});
