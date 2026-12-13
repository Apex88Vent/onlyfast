import { GForceIndicator } from "@/features/track-trace/views/GForceIndicator";
import type { ReactNode } from 'react';
import { BarChart3, BookOpen, CalendarDays, Route, ScanLine, Sparkles, Check, ClipboardCheck, Wrench, Share2, Facebook, Instagram } from 'lucide-react';

const highlights = [
  {
    title: 'Setup Notebook',
    icon: BookOpen,
    description: 'Keep your race car setup notebook in your pocket. Start with a baseline and record what changed between sessions.',
    example: ['Save a base setup', 'Log race-weekend adjustments', 'Compare setups side by side'],
  },
  {
    title: 'Setup Assist',
    icon: Sparkles,
    description: 'Get AI racing setup assistance based on your settings and driver feedback. In 2027, Setup Assist will also use Track Trace data to guide your next adjustment.',
    example: ['Describe what the car is doing', 'Review suggested changes', 'Record what you try'],
  },
  {
    title: 'Track Trace',
    icon: Route,
    description: 'Turn your phone into a racing telemetry system. Record, analyze and compare your performance on track, then use that information to make smarter setup decisions.',
    example: ['GPS lap timing', 'Track mapping', 'Racing line comparisons', 'Sector timing', 'Speed analysis', 'G-force analysis', 'Optimum lap calculations', 'Telemetry-informed Setup Assist'],
  },
];

const toolkit = [
  { title: 'Scan Timing', icon: ScanLine, text: 'Import results from a timing screenshot.' },
  { title: 'Performance Analytics', icon: BarChart3, text: 'Compare lap times and results across weekends.' },
  { title: 'Race Schedule', icon: CalendarDays, text: 'Plan upcoming track dates.' },
  { title: 'Race Preparation', icon: ClipboardCheck, text: 'Check off tasks before you head to the track.' },
  { title: 'Parts Reference', icon: Wrench, text: 'Look up parts for your car.' },
  { title: 'Setup Sharing', icon: Share2, text: 'Share setups with your crew.' },
];

const upcomingProMonthly = '$7.99/month';

// Acquisition copy for the independently released marketing homepage.
const upcomingMemberships = [
  {
    name: 'Sportsman', monthly: '$4.99/month',
    features: [
      'One car class', '2 active base setups', '5 active race-weekend setup saves',
      'Race setups become read-only after 48 hours',
      '2 timing scans per race weekend', '1 Setup Assist per race weekend',
      'No advertisements',
    ],
  },
  {
    name: 'Pro', monthly: upcomingProMonthly, annual: '$60/year',
    features: [
      'One car class', 'Unlimited base setups', 'Unlimited race-weekend saves', 'Unlimited editing', 'Unlimited timing scans',
      'Unlimited Setup Assist', 'Track Trace (beta)', 'No advertisements',
    ],
  },
  {
    name: 'Factory', monthly: '$14.99/month',
    features: ['Unlimited car classes', 'Everything included in Pro', 'No advertisements'],
  },
];

export function ProPromotion({ review, children }: { review: boolean; children: ReactNode }) {
  return <aside className="of-container of-promo" aria-labelledby="of-promo-title">
    <div>
      <p className="of-eyebrow">{review ? 'PREVIEW ONLY · OFFER PENDING VERIFICATION' : 'PRO PRICE PROTECTION'}</p>
      <h2 id="of-promo-title">More Speed. Same Price.</h2>
      <p className="of-lock">Lock in Pro for $5/month. Forever.</p>
      <p>Subscribe to OnlyFast Pro before the new pricing takes effect and receive all the new Pro features, including Track Trace, without the price increase.</p>
      <p>Qualifying subscribers keep their original price indefinitely while they maintain the same eligible paid Pro subscription.</p>
    </div>
    <div className="of-promo-action" role="group" aria-labelledby="of-lock-title">
      <strong id="of-lock-title">Lock In Your Price</strong>
      <p>Apple $5.00/month · Google Play $4.99/month</p>
      {children}
    </div>
  </aside>;
}

const socials = [
  { name: 'Facebook', icon: Facebook, href: 'https://www.facebook.com/profile.php?id=61570795343961' },
  { name: 'Instagram', icon: Instagram, href: 'https://www.instagram.com/onlyfast.app/' },
];

export function SocialLinks({ compact = false }: { compact?: boolean }) {
  return <div className="of-social-links">
    {socials.map(({ name, icon: Icon, href }) => (
      <a key={name} href={href} target="_blank" rel="noopener noreferrer" aria-label={`OnlyFast on ${name} (opens in a new tab)`}>
        <Icon aria-hidden="true" size={22} />{!compact && name}
      </a>
    ))}
  </div>;
}

export function MarketingFeatures() {
  return <section id="features" className="of-section of-features" aria-labelledby="of-features-title">
    <div className="of-container">
      <div className="of-section-heading">
        <div>
          <h2 id="of-features-title">Bring your setup and lap data together.</h2>
        </div>
        <p>Built for dirt track racing, pavement oval racing and road racing.</p>
      </div>
      <div className="of-highlight-grid">
        {highlights.map(({ title, icon: Icon, description, example }) => (
          <article key={title} className="of-highlight">
            {title === "Track Trace" && (
              <figure className="of-gauge">
                <GForceIndicator size="large" lateralG={1.2} brakingG={0.5} accelG={0} speedMph={null} />
                <figcaption>Sample G-force data</figcaption>
              </figure>
            )}
            <div className="of-highlight-icon"><Icon size={27} aria-hidden="true" /></div>
            <h3>{title}</h3>
            {title === 'Track Trace' && <p className="of-trace-launch">Coming in 2027 · Beta</p>}
            <p>{description}</p>
            <ul>{example.map(step => <li key={step}>{step}</li>)}</ul>
          </article>
        ))}
      </div>
      <div className="of-campaign-toolkit">
        {toolkit.map(({ title, icon: Icon, text }) => (
          <article className="of-feature" key={title}>
            <Icon size={24} aria-hidden="true" />
            <h3>{title}</h3>
            <p>{text}</p>
          </article>
        ))}
      </div>
    </div>
  </section>;
}

export function MarketingMemberships() {
  return <section id="pricing" className="of-section of-pricing" aria-labelledby="of-pricing-title">
    <div className="of-container">
      <div className="of-section-heading">
        <h2 id="of-pricing-title">2027 memberships</h2>
        <p>These plans are coming with the 2027 release.</p>
      </div>
      <div className="of-plan-grid">
        {upcomingMemberships.map(({ name, monthly, annual, features }) => (
          <article key={name} className={annual ? 'of-plan of-plan-featured' : 'of-plan'}>
            <h3>{name}</h3>
            <p className="of-plan-price">{monthly}</p>
            {annual && <p className="of-plan-annual">or {annual} · Save about 37% vs. monthly</p>}
            <ul>{features.map(feature => <li key={feature}><Check size={16} aria-hidden="true" />{feature}</li>)}</ul>
          </article>
        ))}
      </div>
      <p className="of-pricing-note">Upcoming US pricing in USD. Stores will show local prices and available offers.</p>
    </div>
  </section>;
}
