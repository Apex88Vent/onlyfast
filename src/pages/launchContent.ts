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
  {
    name: 'Shane Sexton',
    description: 'Lightning Sprints · 410 Non-Wing Sprint Cars · 305 RaceSavers',
    quote: 'The program itself easy to use across multiple different cars we run, going from lightning sprints to 410 non-wing sprint cars. We can keep track of our whole operation, and as we move into ALSO racing 305 RaceSavers this year, it will be really useful!',
    photo: '/marketing/shane-sexton.svg',
    alt: 'Shane Sexton’s initials in blue and white',
  },
  {
    name: 'Brandon Jesina',
    description: 'Stock car racer · Navy veteran',
    quote: "I didn't think that it would be as useful as it would be, racing stock cars. But seeing what Track Trace can do on top of the season management features has made it irreplaceable!",
    photo: '/marketing/brandon-jesina-77.svg',
    alt: 'Brandon Jesina’s No. 77',
  },
  {
    name: 'Chase Wilson',
    description: '2026 class Rookie of the Year',
    quote: "I've been racing most of my life, in different classes. OnlyFast has taken so much of the guess work out of moving into a new class this last year. Not only that, I'm able to share setups and ideas with my crew with just a code. Happy to be using it again this season.",
    photo: '/marketing/chase-wilson.svg',
    alt: 'Chase Wilson’s initials in green and white',
  },
];

export function publishedDrivers(entries: Ambassador[]) {
  return entries.filter(({ name, description, quote, photo, alt }) =>
    [name, description, quote, photo, alt].every(value => typeof value === 'string' && value.trim().length > 0));
}

export function tulsaOfferVisible(review: boolean, event = launchMarketing.tulsa) {
  return event.enabled && !!event.code.trim() && (review || event.offerVerified);
}
