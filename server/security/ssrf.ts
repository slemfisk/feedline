import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import { config } from '../config.ts';

const SAFE_LOCAL_ASSET_RE = /^\/src\/assets\/images\/[a-zA-Z0-9._-]+$/;

export class FeedFetchError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly retryable: boolean;

  constructor(code: string, message: string, statusCode = 400, retryable = false) {
    super(message);
    this.name = 'FeedFetchError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((part) => Number.parseInt(part, 10));
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function inCidr4(ipInt: number, base: string, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (ipv4ToInt(base) & mask);
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.split('%')[0].trim().toLowerCase();

  if (net.isIPv4(ip)) {
    const val = ipv4ToInt(ip);
    const blockedRanges: Array<[string, number]> = [
      ['0.0.0.0', 8],       // Unspecified / "this" network
      ['10.0.0.0', 8],      // Private RFC1918
      ['100.64.0.0', 10],   // Carrier-grade NAT RFC6598
      ['127.0.0.0', 8],     // Loopback
      ['169.254.0.0', 16],  // Link-local / cloud metadata
      ['172.16.0.0', 12],   // Private RFC1918
      ['192.0.0.0', 24],    // IETF protocol assignments
      ['192.0.2.0', 24],    // TEST-NET-1
      ['192.168.0.0', 16],  // Private RFC1918
      ['198.18.0.0', 15],   // Benchmarking
      ['198.51.100.0', 24], // TEST-NET-2
      ['203.0.113.0', 24],  // TEST-NET-3
      ['224.0.0.0', 4],     // Multicast
      ['240.0.0.0', 4],     // Reserved / Broadcast
    ];
    return blockedRanges.some(([base, prefix]) => inCidr4(val, base, prefix));
  }

  if (net.isIPv6(ip)) {
    // Improved: parse IPv6 into 16-bit groups instead of string-prefix checks. WHATWG URL
    // normalizes "[::ffff:127.0.0.1]" to "[::ffff:7f00:1]", which the old prefix check let
    // through to loopback / cloud metadata (SSRF bypass). Embedded IPv4 forms are now
    // extracted and re-checked against the IPv4 blocklist.
    const groups = expandIpv6(ip);
    if (!groups) return true;

    const embeddedV4 = (hi: number, lo: number) =>
      `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
    const allZero = (from: number, to: number) => groups.slice(from, to).every((g) => g === 0);

    // ::/128 unspecified and ::1/128 loopback
    if (allZero(0, 7) && (groups[7] === 0 || groups[7] === 1)) return true;
    // ::ffff:0:0/96 IPv4-mapped
    if (allZero(0, 5) && groups[5] === 0xffff) return isBlockedIp(embeddedV4(groups[6], groups[7]));
    // ::ffff:0:0:0/96 IPv4-translated (SIIT)
    if (allZero(0, 4) && groups[4] === 0xffff && groups[5] === 0) {
      return isBlockedIp(embeddedV4(groups[6], groups[7]));
    }
    // ::/96 deprecated IPv4-compatible
    if (allZero(0, 6)) return isBlockedIp(embeddedV4(groups[6], groups[7]));
    // 64:ff9b::/96 NAT64 well-known prefix
    if (groups[0] === 0x64 && groups[1] === 0xff9b && allZero(2, 6)) {
      return isBlockedIp(embeddedV4(groups[6], groups[7]));
    }
    // 64:ff9b:1::/48 local-use NAT64
    if (groups[0] === 0x64 && groups[1] === 0xff9b && groups[2] === 1) return true;
    // 2002::/16 6to4 embeds an IPv4 address in bits 16-47
    if (groups[0] === 0x2002) return isBlockedIp(embeddedV4(groups[1], groups[2]));
    // 2001::/32 Teredo (tunnels to arbitrary IPv4, including private ranges)
    if (groups[0] === 0x2001 && groups[1] === 0) return true;
    // 2001:db8::/32 Documentation
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;
    // 100::/64 discard-only
    if (groups[0] === 0x0100 && allZero(1, 4)) return true;
    // fc00::/7 Unique local addresses
    if ((groups[0] & 0xfe00) === 0xfc00) return true;
    // fe80::/10 link-local and fec0::/10 deprecated site-local
    if ((groups[0] & 0xffc0) === 0xfe80 || (groups[0] & 0xffc0) === 0xfec0) return true;
    // ff00::/8 Multicast
    if ((groups[0] & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

/** Expands an IPv6 string (incl. "::" and dotted-quad tails) into eight 16-bit groups. */
function expandIpv6(ip: string): number[] | null {
  let text = ip;
  // Convert a trailing dotted-quad (e.g. ::ffff:1.2.3.4) into two hex groups.
  const dotted = text.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    if (!net.isIPv4(dotted[2])) return null;
    const n = ipv4ToInt(dotted[2]);
    text = `${dotted[1]}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }

  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;

  const parts = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail];
  const groups = parts.map((p) => (/^[0-9a-f]{1,4}$/.test(p) ? Number.parseInt(p, 16) : NaN));
  return groups.length === 8 && groups.every(Number.isFinite) ? groups : null;
}

export function normalizeHttpUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new FeedFetchError('INVALID_URL', 'Please enter a website or feed URL.', 400);
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new FeedFetchError('INVALID_URL', 'The entered URL is not valid.', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new FeedFetchError('INVALID_PROTOCOL', 'Only http and https URLs are supported.', 400);
  }

  if (parsed.username || parsed.password) {
    throw new FeedFetchError('INVALID_URL', 'URLs with embedded credentials are not allowed.', 400);
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new FeedFetchError('BLOCKED_HOST', 'Local or private network hosts are not allowed.', 400);
  }

  return parsed;
}

/**
 * Produces a stable canonical key for duplicate subscription detection
 * (lowercase protocol/host, strips default ports, trims redundant trailing slash).
 */
export function canonicalizeFeedUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    parsed.protocol = parsed.protocol.toLowerCase();
    parsed.hostname = parsed.hostname.toLowerCase();
    if (
      (parsed.protocol === 'https:' && parsed.port === '443') ||
      (parsed.protocol === 'http:' && parsed.port === '80')
    ) {
      parsed.port = '';
    }
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim().toLowerCase().replace(/\/+$/, '');
  }
}

export async function assertSafePublicUrl(url: URL): Promise<ResolvedAddress[]> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const ipVersion = net.isIP(host);
  if (ipVersion === 4 || ipVersion === 6) {
    if (isBlockedIp(host)) {
      throw new FeedFetchError('BLOCKED_IP', 'Private or reserved IP addresses are not allowed.', 400);
    }
    return [{ address: host, family: ipVersion }];
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new FeedFetchError('DNS_FAILED', `Could not resolve hostname "${host}".`, 422, true);
  }

  if (!records.length) {
    throw new FeedFetchError('DNS_FAILED', `No public address found for "${host}".`, 422);
  }

  const validated: ResolvedAddress[] = [];
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new FeedFetchError(
        'BLOCKED_IP',
        'Destination resolves to a private or reserved network address.',
        400
      );
    }
    const fam = rec.family === 6 ? 6 : 4;
    validated.push({ address: rec.address, family: fam });
  }

  return validated;
}

export function sanitizePublicAssetUrl(rawUrl: string | null | undefined, baseUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (SAFE_LOCAL_ASSET_RE.test(trimmed)) return trimmed;

  try {
    const resolved = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    if (resolved.username || resolved.password) return null;
    const host = resolved.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return null;
    }
    if (net.isIP(host) && isBlockedIp(host)) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

export interface SafeFetchResult {
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
  /** True when the server answered 304 to a conditional request; body is empty. */
  notModified: boolean;
  etag: string | null;
  lastModified: string | null;
}

/** HTTP cache validators from a previous response, sent back as a conditional GET. */
export interface ConditionalHeaders {
  etag?: string | null;
  lastModified?: string | null;
}

function firstHeader(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.trim() ? v.trim() : null;
}

interface RawHttpHopResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function requestWithPinnedIps(
  url: URL,
  pinnedAddresses: ResolvedAddress[],
  acceptHeader: string,
  timeoutMs: number,
  extraHeaders: Record<string, string> = {}
): Promise<RawHttpHopResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err: Error | null, result?: RawHttpHopResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(result!);
    };

    const isHttps = url.protocol === 'https:';
    const transport = isHttps ? https : http;

    const pinnedLookup: NonNullable<http.RequestOptions['lookup']> = (
      _hostname,
      options,
      callback
    ) => {
      const wantAll = typeof options === 'object' && options !== null && Boolean(options.all);
      if (wantAll) {
        callback(null, pinnedAddresses);
      } else {
        const first = pinnedAddresses[0];
        callback(null, first.address, first.family);
      }
    };

    const reqOptions: https.RequestOptions = {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || undefined,
      path: `${url.pathname}${url.search}`,
      method: 'GET',
      headers: {
        Host: url.host,
        'User-Agent': config.userAgent,
        Accept: acceptHeader,
        'Accept-Encoding': 'gzip, deflate, br',
        ...extraHeaders,
      },
      lookup: pinnedLookup,
      ...(isHttps ? { servername: url.hostname } : {}),
    };

    const req = transport.request(reqOptions, (res) => {
      const status = res.statusCode ?? 0;

      // For redirects or error responses, drain immediately without buffering large bodies
      if ((status >= 300 && status < 400) || status < 200 || status >= 400) {
        res.resume();
        finish(null, { status, headers: res.headers, body: '' });
        return;
      }

      const contentLengthHeader = res.headers['content-length'];
      if (typeof contentLengthHeader === 'string') {
        const len = Number.parseInt(contentLengthHeader, 10);
        if (Number.isFinite(len) && len > config.maxResponseBytes) {
          res.destroy();
          finish(
            new FeedFetchError(
              'RESPONSE_TOO_LARGE',
              'Feed response exceeds the 2 MB size limit.',
              413
            )
          );
          return;
        }
      }

      const encoding = String(res.headers['content-encoding'] || '').toLowerCase().trim();
      let stream: NodeJS.ReadableStream = res;
      if (encoding === 'gzip') {
        stream = res.pipe(zlib.createGunzip());
      } else if (encoding === 'deflate') {
        stream = res.pipe(zlib.createInflate());
      } else if (encoding === 'br') {
        stream = res.pipe(zlib.createBrotliDecompress());
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;

      stream.on('data', (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.byteLength;
        if (totalBytes > config.maxResponseBytes) {
          res.destroy();
          req.destroy();
          finish(
            new FeedFetchError(
              'RESPONSE_TOO_LARGE',
              'Feed response exceeds the 2 MB size limit.',
              413
            )
          );
          return;
        }
        chunks.push(buf);
      });

      stream.on('end', () => {
        finish(null, {
          status,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });

      stream.on('error', () => {
        finish(
          new FeedFetchError(
            'NETWORK_ERROR',
            'Unable to decode or read the feed response.',
            502,
            true
          )
        );
      });
    });

    const timer = setTimeout(() => {
      req.destroy();
      finish(
        new FeedFetchError(
          'FETCH_TIMEOUT',
          'The feed server took too long to respond.',
          502,
          true
        )
      );
    }, timeoutMs);

    req.on('error', () => {
      finish(
        new FeedFetchError('NETWORK_ERROR', 'Unable to reach the feed server.', 502, true)
      );
    });

    req.end();
  });
}

export async function safeFetchText(
  initialUrl: string,
  acceptHeader = 'application/rss+xml, application/atom+xml, application/feed+json, application/json, application/xml, text/xml, text/html;q=0.8, */*;q=0.5',
  conditional: ConditionalHeaders = {}
): Promise<SafeFetchResult> {
  let currentUrl = normalizeHttpUrl(initialUrl);
  const startedAt = Date.now();

  // Conditional GET: lets unchanged feeds answer 304 with no body instead of the full feed.
  const conditionalHeaders: Record<string, string> = {};
  if (conditional.etag) conditionalHeaders['If-None-Match'] = conditional.etag;
  if (conditional.lastModified) conditionalHeaders['If-Modified-Since'] = conditional.lastModified;

  for (let hop = 0; hop <= config.maxRedirects; hop++) {
    const pinnedAddresses = await assertSafePublicUrl(currentUrl);

    const elapsed = Date.now() - startedAt;
    const remainingMs = Math.max(1000, config.fetchTimeoutMs - elapsed);

    const response = await requestWithPinnedIps(
      currentUrl,
      pinnedAddresses,
      acceptHeader,
      remainingMs,
      conditionalHeaders
    );

    if (response.status === 304) {
      return {
        finalUrl: currentUrl.toString(),
        status: 304,
        contentType: '',
        body: '',
        notModified: true,
        etag: firstHeader(response.headers.etag) ?? conditional.etag ?? null,
        lastModified:
          firstHeader(response.headers['last-modified']) ?? conditional.lastModified ?? null,
      };
    }

    if (response.status >= 300 && response.status < 400) {
      const locationHeader = response.headers.location;
      const location = Array.isArray(locationHeader) ? locationHeader[0] : locationHeader;
      if (!location) {
        throw new FeedFetchError(
          'INVALID_REDIRECT',
          'Feed server returned a redirect without a target URL.',
          502
        );
      }
      if (hop === config.maxRedirects) {
        throw new FeedFetchError(
          'TOO_MANY_REDIRECTS',
          'Feed URL exceeded the maximum number of redirects.',
          502
        );
      }
      let resolvedRedirect: URL;
      try {
        resolvedRedirect = new URL(location, currentUrl);
      } catch {
        throw new FeedFetchError(
          'INVALID_REDIRECT',
          'Feed server returned a malformed redirect URL.',
          502
        );
      }
      // Enforce full protocol, credential, and hostname rules on every redirect hop
      currentUrl = normalizeHttpUrl(resolvedRedirect.toString());
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      const retryable = response.status >= 500 || response.status === 429;
      throw new FeedFetchError(
        `HTTP_${response.status}`,
        `Upstream server responded with status ${response.status}.`,
        response.status === 404 ? 422 : 502,
        retryable
      );
    }

    const rawContentType = response.headers['content-type'];
    const contentType = (
      Array.isArray(rawContentType) ? rawContentType[0] : rawContentType || ''
    ).toLowerCase();

    return {
      finalUrl: currentUrl.toString(),
      status: response.status,
      contentType,
      body: response.body,
      notModified: false,
      etag: firstHeader(response.headers.etag),
      lastModified: firstHeader(response.headers['last-modified']),
    };
  }

  throw new FeedFetchError('TOO_MANY_REDIRECTS', 'Too many redirects.', 502);
}
