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
  width: number;
  height: number;
};

// Add approved portraits and verbatim quotes in display order. Photos use public/marketing/.
export const ambassadors: Ambassador[] = [
  {
    name: 'Thomas Soper',
    description: 'Multiple race winner · Navy veteran',
    quote: '‘If you give up now, you will end up where you started.’ is one of my favorite quotes. Moving into the Sport Mods recently, there were times when giving up seemed like the easy road I could take. But with OnlyFast, it made that transition to these cars much easier and lead to alot of success so far!',
    photo: '/marketing/thomas-soper-64.jpg',
    width: 960,
    height: 960,
    alt: 'Thomas Soper waving the checkered flag atop his No. 64 Sport Mod',
  },
  {
    name: 'Shane Sexton',
    description: 'Lightning Sprints · 410 Non-Wing Sprint Cars · 305 RaceSavers',
    quote: 'The program itself easy to use across multiple different cars we run, going from lightning sprints to 410 non-wing sprint cars. We can keep track of our whole operation, and as we move into ALSO racing 305 RaceSavers this year, it will be really useful!',
    photo: '/marketing/shane-sexton.jpg',
    width: 1146,
    height: 815,
    alt: 'Shane Sexton racing his blue non-wing sprint car on dirt',
  },
  {
    name: 'Brandon Jesina',
    description: 'Stock car racer · Navy veteran',
    quote: "I didn't think that it would be as useful as it would be, racing stock cars. But seeing what Track Trace can do on top of the season management features has made it irreplaceable!",
    photo: '/marketing/brandon-jesina-77.jpg',
    width: 2048,
    height: 1365,
    alt: 'Brandon Jesina’s red, white and blue No. 77 stock car on track',
  },
  {
    name: 'Chase Wilson',
    description: '2026 class Rookie of the Year',
    quote: "I've been racing most of my life, in different classes. OnlyFast has taken so much of the guess work out of moving into a new class this last year. Not only that, I'm able to share setups and ideas with my crew with just a code. Happy to be using it again this season.",
    photo: '/marketing/chase-wilson.jpg',
    width: 1536,
    height: 2048,
    alt: 'Chase Wilson holding his heat race winner sign at Marysville Raceway',
  },
];

export function publishedDrivers(entries: Ambassador[]) {
  return entries.filter(({ name, description, quote, photo, alt }) =>
    [name, description, quote, photo, alt].every(value => typeof value === 'string' && value.trim().length > 0));
}

export function tulsaOfferVisible(review: boolean, event = launchMarketing.tulsa) {
  return event.enabled && !!event.code.trim() && (review || event.offerVerified);
}
