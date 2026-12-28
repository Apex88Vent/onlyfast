// Only the 2027 marketing review and release use this content.
export const launchMarketing = {
  tulsa: {
    enabled: true,
    code: 'Tulsa27',
    // Apple offer reference TULSA2027 is not evidence of the customer-facing code.
    // Confirm the public code, checkout and terms before publishing the offer.
    offerVerified: false,
  },
  video: {
    urlOrId: 'https://youtu.be/QcoWkmoIisI',
    title: 'OnlyFast 2027 commercial',
    heading: 'OnlyFast on air.',
  },
};

export type Ambassador = {
  name: string;
  description: string;
  quote: string;
  photo: string;
  alt: string;
  photoPosition?: string;
};

// Add approved portraits and verbatim quotes in display order. Photos use public/marketing/.
export const ambassadors: Ambassador[] = [
  {
    name: 'Thomas Soper',
    description: 'Multiple race winner · Navy veteran',
    quote: '‘If you give up now, you will end up where you started.’ is one of my favorite quotes. Moving into the Sport Mods recently, there were times when giving up seemed like the easy road I could take. But with OnlyFast, it made that transition to these cars much easier and lead to alot of success so far!',
    photo: '/marketing/thomas-soper-64.svg',
    alt: 'Thomas Soper’s No. 64',
  },
];

export function publishedDrivers(entries: Ambassador[]) {
  return entries.filter(({ name, description, quote, photo, alt }) =>
    [name, description, quote, photo, alt].every(value => typeof value === 'string' && value.trim().length > 0));
}

export function tulsaOfferVisible(review: boolean, event = launchMarketing.tulsa) {
  return event.enabled && !!event.code.trim() && (review || event.offerVerified);
}
