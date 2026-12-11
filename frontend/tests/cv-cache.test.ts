import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cachedSearch, invalidateSearchCache } from '../lib/cache/searchCache';

test('CV page cache isolates roles, filters and cursors, expires, and invalidates pending reads', async t => {
  delete process.env.REDIS_URL;
  await invalidateSearchCache();
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const params = { query: 'Engineer', cursor: 'page-1' };
  let calls = 0;
  const load = async () => ++calls;
  assert.equal((await cachedSearch('admin', params, load)).cached, false);
  assert.equal((await cachedSearch('admin', { cursor: 'page-1', query: 'Engineer' }, load)).cached, true);
  assert.equal((await cachedSearch('recruiter', params, load)).cached, false);
  assert.equal((await cachedSearch('admin', { ...params, cursor: 'page-2' }, load)).cached, false);
  assert.equal((await cachedSearch('admin', { ...params, query: 'Nurse' }, load)).cached, false);
  now += 61_000;
  assert.equal((await cachedSearch('admin', params, load)).cached, false);
  assert.equal(calls, 5);

  await invalidateSearchCache();
  let release!: (n: number) => void;
  const pending = new Promise<number>(resolve => { release = resolve; });
  const old = cachedSearch('admin', params, () => pending);
  const shared = cachedSearch('admin', params, async () => { throw new Error('Duplicate load'); });
  await invalidateSearchCache();
  assert.equal((await cachedSearch('admin', params, async () => 10)).value, 10);
  release(1);
  assert.equal((await old).value, 1);
  assert.equal((await shared).value, 1);
  assert.deepEqual(await cachedSearch('admin', params, load), { value: 10, cached: true });
  await invalidateSearchCache();
  await assert.rejects(cachedSearch('admin', params, async () => { throw new Error('DB unavailable'); }));
  assert.equal((await cachedSearch('admin', params, load)).cached, false);
});

