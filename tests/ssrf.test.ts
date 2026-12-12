import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertSafePublicUrl,
  isBlockedIp,
  normalizeHttpUrl,
  sanitizePublicAssetUrl,
} from '../server/security/ssrf.ts';

describe('isBlockedIp', () => {
  it('blocks private, loopback and metadata IPv4', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1']) {
      assert.equal(isBlockedIp(ip), true, ip);
    }
  });

  it('allows public IPv4', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34']) {
      assert.equal(isBlockedIp(ip), false, ip);
    }
  });

  // Regression: WHATWG URL rewrites [::ffff:127.0.0.1] to [::ffff:7f00:1], which bypassed
  // the old string-prefix check.
  it('blocks IPv4 embedded in IPv6 (mapped, compatible, NAT64, 6to4, Teredo)', () => {
    for (const ip of [
      '::1',
      '::',
      '::ffff:7f00:1',
      '::ffff:127.0.0.1',
      '::ffff:a9fe:a9fe',
      '::7f00:1',
      '::ffff:0:a00:1',
      '64:ff9b::7f00:1',
      '64:ff9b:1::1',
      '2002:7f00:1::',
      '2002:c0a8:101::1',
      '2001:0:4136:e378::1',
      '2001:db8::1',
      'fd00::1',
      'fc12::1',
      'fe80::1',
      'fec0::1',
      'ff02::1',
      '0:0:0:0:0:ffff:7f00:1',
    ]) {
      assert.equal(isBlockedIp(ip), true, ip);
    }
  });

  it('allows public IPv6, including mapped/6to4 forms of public IPv4', () => {
    for (const ip of ['2606:4700:4700::1111', '2a00:1450:4001:80b::200e', '::ffff:8.8.8.8', '2002:808:808::1']) {
      assert.equal(isBlockedIp(ip), false, ip);
    }
  });

  it('treats unparseable input as blocked', () => {
    assert.equal(isBlockedIp('not-an-ip'), true);
    assert.equal(isBlockedIp(''), true);
  });
});

describe('assertSafePublicUrl', () => {
  it('rejects bracketed IPv6 hosts that point at loopback or metadata', async () => {
    for (const raw of [
      'http://[::ffff:127.0.0.1]/',
      'http://[::127.0.0.1]/',
      'http://[64:ff9b::7f00:1]/',
      'http://[2002:7f00:1::]/',
      'http://[::ffff:169.254.169.254]/latest/meta-data',
    ]) {
      await assert.rejects(assertSafePublicUrl(normalizeHttpUrl(raw)), { code: 'BLOCKED_IP' }, raw);
    }
  });

  it('rejects decimal/short IPv4 forms after URL normalization', async () => {
    await assert.rejects(assertSafePublicUrl(normalizeHttpUrl('http://2130706433/')), { code: 'BLOCKED_IP' });
    await assert.rejects(assertSafePublicUrl(normalizeHttpUrl('http://127.1/')), { code: 'BLOCKED_IP' });
  });
});

describe('normalizeHttpUrl', () => {
  it('rejects local hostnames, credentials and other schemes', () => {
    assert.throws(() => normalizeHttpUrl('http://localhost/feed'), { code: 'BLOCKED_HOST' });
    assert.throws(() => normalizeHttpUrl('http://user:pw@example.com/'), { code: 'INVALID_URL' });
    // Inputs without an http(s) scheme are prefixed with https://, so other schemes never survive.
    assert.equal(normalizeHttpUrl('ftp://example.com/').protocol, 'https:');
  });
});

describe('sanitizePublicAssetUrl', () => {
  it('drops asset URLs that point at mapped loopback addresses', () => {
    assert.equal(sanitizePublicAssetUrl('http://[::ffff:127.0.0.1]/x.png'), null);
    assert.equal(sanitizePublicAssetUrl('https://example.com/x.png'), 'https://example.com/x.png');
  });
});
