// January 2 at midnight in Los Angeles (PST). Not a subscription cutoff.
const holidayEnd = '2027-01-02T00:00:00-08:00';

export const marketing = {
  christmas: {
    enabled: true,
    expiresAt: holidayEnd,
    label: 'THE ONLYFAST CHRISTMAS SPECIAL',
    headline: 'Unwrap More Speed.',
    intro: 'Get a head start on your 2027 racing season.',
  },
  pro: {
    enabled: true,
    // First ineligible instant in 003-production-pro-continuity.sql. This is
    // only a copy boundary. The provider and server determine eligibility.
    eligibilityCutoff: '2027-01-01T00:00:00-08:00',
    storePrices: ['Apple $5.00/month', 'Google Play $4.99/month'],
    current: {
      headline: 'Get OnlyFast Pro.',
      price: 'Pro from $4.99/month.',
      description: 'Download OnlyFast, sign in and choose monthly Pro in the app.',
      action: 'Get Pro',
      terms: 'US prices. Renews monthly unless canceled. Your store shows trial eligibility and local pricing.',
      reminder: 'Race with Pro today.',
    },
    seasonalDownload: {
      headline: 'Unwrap More Speed.',
      price: 'OnlyFast for iOS and Android.',
      description: 'See available plans and local prices in the app.',
      action: 'Download OnlyFast',
      terms: '',
      reminder: 'Get OnlyFast on your phone.',
    },
    existing: {
      headline: 'More Speed. Same Price.',
      price: 'Your Pro rate stays with you.',
      description: 'Qualifying subscribers keep their original rate and get all the new Pro features, including Track Trace.',
      action: 'Open OnlyFast',
      terms: 'Maintain your qualifying subscription to retain your rate.',
      reminder: 'Already on Pro? See your rate protection.',
    },
    label: 'ONLYFAST PRO',
    headline: 'More Speed. Same Price.',
    price: '$5/month. Forever.',
    description: 'Join Pro before January 1 and keep your rate.',
    benefit: 'All new Pro features. Same monthly price.',
    trackTrace: 'Includes Track Trace when released.',
    action: 'Lock In Your Price',
    terms: 'US monthly rates. Enroll before midnight Pacific on January 1, 2027. Maintain your qualifying subscription to retain your rate.',
    reminder: 'Why wait? Lock in Pro for $5 forever.',
  },
  video: {
    enabled: true,
    urlOrId: '0cSKM5S743g',
    expiresAt: holidayEnd as string | null, // Use null for an evergreen video.
    title: 'OnlyFast Christmas promotional video',
    heading: 'Unwrap More Speed.',
    thumbnail: '/marketing/christmas-video-thumbnail.jpg',
  },
  youtubeChannel: '',
};

export const storeLinks = {
  apple: 'https://apps.apple.com/us/app/onlyfast/id6792149373',
  google: 'https://play.google.com/store/apps/details?id=app.onlyfast',
};

function youtubeUrl(input: string) {
  try {
    const url = new URL(input);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port) return url;
  } catch {
    // A missing or invalid setting must leave no placeholder.
  }
}

const validId = /^[\w-]{11}$/;
const youtubeHost = /^(www\.|m\.)?youtube\.com$/;

export function videoId(input: string) {
  const value = input.trim();
  if (validId.test(value)) return value;
  const url = youtubeUrl(value);
  if (!url) return null;
  let id;
  if (url.hostname === 'youtu.be') id = url.pathname.slice(1).replace(/\/$/, '');
  else if (youtubeHost.test(url.hostname) || url.hostname === 'www.youtube-nocookie.com') {
    id = url.pathname === '/watch'
      ? url.searchParams.get('v')
      : url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)\/?$/)?.[1];
  }
  return id && validId.test(id) ? id : null;
}

export function channelUrl(input: string) {
  const url = youtubeUrl(input);
  return url && youtubeHost.test(url.hostname) && /^\/(?:@|channel\/|user\/|c\/)[^/]+\/?$/.test(url.pathname)
    ? url.href : null;
}

// A current-price ad does not require 2027 products. Preview and production
// use the same verification gate for any promise about future renewals.
export function verifiedProtection(campaign?: string, promotion?: string) {
  return campaign === 'true' && promotion === 'verified';
}

export type ProOffer = typeof marketing.pro.current | typeof marketing.pro.existing | typeof marketing.pro;

export function campaignAt(now: number, verified: boolean, config = marketing) {
  const { christmas, video, pro } = config;
  const end = Date.parse(christmas.expiresAt);
  const cutoff = Date.parse(pro.eligibilityCutoff);
  const festive = christmas.enabled && now < end;
  const accepting = now < cutoff;
  // Never solicit new qualifying subscriptions after the cutoff or imply
  // that ending the Christmas campaign terminates price protection.
  let offer: ProOffer | null = null;
  if (pro.enabled && accepting) offer = verified ? pro : pro.current;
  if (pro.enabled && verified && now >= cutoff) offer = pro.existing;
  if (pro.enabled && !verified && !accepting && festive) offer = pro.seasonalDownload;
  const videoEnd = video.expiresAt === null ? Infinity : Date.parse(video.expiresAt);
  return {
    festive,
    existingOnly: verified && !accepting,
    offer,
    accepting,
    video: video.enabled && now < videoEnd ? videoId(video.urlOrId) : null,
    nextChange: Math.min(...[cutoff, end, videoEnd].filter(time => time > now)),
  };
}
