import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cacheResult} from '../browser/utils.js';

test('a cached result is shared until the key changes', async () => {
  let calls = 0;
  let key = 'a';
  const cached = cacheResult(
    () => key,
    async () => ++calls
  );
  assert.equal(await cached(), 1);
  assert.equal(await cached(), 1);
  key = 'b';
  assert.equal(await cached(), 2);
});

test('a rejected promise is forgotten, so the next call tries again', async () => {
  let calls = 0;
  const cached = cacheResult(
    () => 'same',
    async () => {
      calls++;
      if (calls === 1) throw new TypeError('Failed to fetch');
      return 'page';
    }
  );
  await assert.rejects(cached(), /Failed to fetch/);
  assert.equal(await cached(), 'page');
  assert.equal(calls, 2);
});

test('a throwing call is not cached', () => {
  let calls = 0;
  const cached = cacheResult(
    () => 'same',
    () => {
      calls++;
      if (calls === 1) throw new Error('no page');
      return 'ok';
    }
  );
  assert.throws(() => cached(), /no page/);
  assert.equal(cached(), 'ok');
});
