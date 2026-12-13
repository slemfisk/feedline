import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { explainFeedError } from '../src/lib/feedErrors.ts';

describe('explainFeedError', () => {
  it('suggests finding a new address for a missing feed', () => {
    const e = explainFeedError({ lastError: 'Upstream server responded with status 404.', lastErrorCode: 'HTTP_404' });
    assert.match(e.title, /no longer at its address/);
    assert.equal(e.suggestRediscover, true);
  });
  it('treats server errors and timeouts as temporary', () => {
    assert.equal(explainFeedError({ lastError: 'x', lastErrorCode: 'HTTP_503' }).suggestRediscover, false);
    assert.equal(explainFeedError({ lastError: 'x', lastErrorCode: 'FETCH_TIMEOUT' }).suggestRediscover, false);
  });
  it('falls back to the stored message for unknown codes (including errors stored before codes existed)', () => {
    const e = explainFeedError({ lastError: 'Something odd happened.', lastErrorCode: null });
    assert.equal(e.hint, 'Something odd happened.');
  });
});
