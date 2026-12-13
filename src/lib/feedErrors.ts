import type { Source } from '../shared/types';

export interface FeedErrorExplanation {
  /** One-line, plain-language description of what is wrong. */
  title: string;
  /** What the user can do about it (or reassurance that it will fix itself). */
  hint: string;
  /** Whether looking for a new feed address on the website is likely to help. */
  suggestRediscover: boolean;
}

/** Turns a source's stored error code into an explanation a non-technical reader can act on. */
export function explainFeedError(source: Pick<Source, 'lastError' | 'lastErrorCode'>): FeedErrorExplanation {
  const code = source.lastErrorCode ?? '';
  const status = /^HTTP_(\d{3})$/.exec(code)?.[1];

  if (status === '404' || status === '410') {
    return {
      title: 'This feed is no longer at its address.',
      hint: 'The site may have moved its feed. Try finding the new address.',
      suggestRediscover: true,
    };
  }
  if (status === '401' || status === '403') {
    return {
      title: 'The site is refusing Feedline’s requests.',
      hint: 'It may block feed readers or need a login. Retry later, or find a different feed for this site.',
      suggestRediscover: true,
    };
  }
  if (status === '429') {
    return {
      title: 'The site asked Feedline to slow down.',
      hint: 'Feedline will wait longer between tries and pick up again on its own.',
      suggestRediscover: false,
    };
  }
  if (status && status.startsWith('5')) {
    return {
      title: 'The site is having problems right now.',
      hint: 'This is usually temporary. Feedline keeps retrying, less often the longer it lasts.',
      suggestRediscover: false,
    };
  }

  switch (code) {
    case 'FETCH_TIMEOUT':
      return {
        title: 'The site took too long to respond.',
        hint: 'It may be slow or overloaded. Feedline will try again later.',
        suggestRediscover: false,
      };
    case 'NETWORK_ERROR':
    case 'DNS_FAILED':
      return {
        title: 'Feedline couldn’t reach the site.',
        hint: 'Check your internet connection. If it lasts, the site may have moved or shut down.',
        suggestRediscover: true,
      };
    case 'INVALID_FEED':
    case 'EMPTY_FEED':
    case 'NO_FEED_FOUND':
      return {
        title: 'The address no longer returns a feed.',
        hint: 'The site may have changed where its feed lives. Try finding the new address.',
        suggestRediscover: true,
      };
    case 'RESPONSE_TOO_LARGE':
      return {
        title: 'This feed is too large to download.',
        hint: 'Feedline limits feeds to 2 MB. The site may offer a smaller feed (for example one category).',
        suggestRediscover: true,
      };
    case 'TOO_MANY_REDIRECTS':
    case 'INVALID_REDIRECT':
      return {
        title: 'The feed address keeps redirecting.',
        hint: 'The site’s setup may have changed. Try finding the new address.',
        suggestRediscover: true,
      };
    case 'BLOCKED_HOST':
    case 'BLOCKED_IP':
      return {
        title: 'The feed now points to a private network address.',
        hint: 'Feedline only fetches public websites, for safety.',
        suggestRediscover: false,
      };
    default:
      return {
        title: 'The last update didn’t work.',
        hint: source.lastError ?? 'Try again, or look for a new feed address.',
        suggestRediscover: true,
      };
  }
}
