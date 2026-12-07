import { BarChart3, BookOpen, CalendarDays, Route, ScanLine, Sparkles, ArrowRight, Check } from 'lucide-react';

const highlights = [
  {
    title: 'Intelligent Setup Assist',
    icon: Sparkles,
    description: 'Use your setup, driver feedback and available performance data to narrow down what to adjust for the next session.',
    example: ['Describe what the car is doing', 'Review suggested changes', 'Record what you try'],
  },
  {
    title: 'Track Trace',
    icon: Route,
    description: 'Review GPS lap times, speed and driving line next to the setup you ran. Compare how the car performed across sessions to make a more informed adjustment.',
    example: ['Record a GPS session', 'Link it to your race setup', 'Review laps, sectors and telemetry'],
  },
];

const toolkit = [
  { title: 'Digital Setup Notebook', icon: BookOpen, text: 'Keep base setups and track every race-weekend change.' },
  { title: 'Race performance analysis', icon: BarChart3, text: 'Review times and results by session and across race weekends.' },
  { title: 'Timing screenshot scanning', icon: ScanLine, text: 'Bring results from timing screenshots into your race records.' },
  { title: 'Race scheduling and organization', icon: CalendarDays, text: 'Plan track dates and keep sessions, setups and results together.' },
];

export const currentProUrl = 'https://onlyfast.app/upgrade';
const upcomingProMonthly = '$7.99/month';

// Acquisition copy for the independently released marketing homepage.
const upcomingMemberships = [
  {
    name: 'Sportsman', monthly: '$4.99/month',
    features: [
      'One car class', '2 active base setups', '5 active race setups',
      'Race setups become read-only after 48 hours',
      '2 timing scans per race weekend', '1 Setup Assist per race weekend',
      'No Track Trace', 'No ads',
    ],
  },
  {
    name: 'Pro', monthly: upcomingProMonthly, annual: '$60/year',
    features: [
      'One car class', 'Unlimited setups', 'Unlimited setup editing', 'Unlimited timing scans',
      'Unlimited Setup Assist', 'Full Track Trace integration', 'No ads',
    ],
  },
  {
    name: 'Factory', monthly: '$14.99/month',
    features: ['Unlimited car classes', 'All Pro features', 'Full Track Trace integration', 'No ads'],
  },
];

export function DecemberPromotion({ review }: { review: boolean }) {
  return <aside className="of-container of-december" aria-labelledby="of-promo-title">
    <div>
      <p className="of-eyebrow">{review ? 'DECEMBER PROMOTION · PENDING VERIFICATION' : 'DECEMBER PROMOTION'}</p>
      <h2 id="of-promo-title">Lock in 2027 Pro for $4.99/month.</h2>
      <p>Join OnlyFast Pro before the 2027 launch and receive the upgraded Pro experience, including Track Trace, while retaining your current monthly membership price.</p>
    </div>
    <div className="of-december-action">
      <p><strong>$4.99/month</strong> grandfathered<br /><span>{upcomingProMonthly} upcoming</span></p>
      <a href={currentProUrl} className="of-button of-button-primary">View current Pro <ArrowRight size={18} aria-hidden="true" /></a>
    </div>
  </aside>;
}

export function MarketingFeatures() {
  return <section id="features" className="of-section of-features" aria-labelledby="of-features-title">
    <div className="of-container">
      <div className="of-section-heading">
        <div>
          <h2 id="of-features-title">Bring your setup and lap data together.</h2>
        </div>
        <p>Built for dirt oval, pavement oval and road racing.</p>
      </div>
      <div className="of-highlight-grid">
        {highlights.map(({ title, icon: Icon, description, example }, index) => (
          <article key={title} className="of-highlight">
            <div className="of-highlight-icon"><Icon size={27} aria-hidden="true" /></div>
            <h3>{title}</h3>
            {index === 1 && <p className="of-trace-launch">GPS timing and telemetry beta · OnlyFast 1.2 at the Tulsa Shootout</p>}
            <p>{description}</p>
            <ol>{example.map(step => <li key={step}>{step}</li>)}</ol>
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
        <p>These plans are coming with the 2027 release. Rookie will be discontinued at launch.</p>
      </div>
      <div className="of-plan-grid">
        {upcomingMemberships.map(({ name, monthly, annual, features }) => (
          <article key={name} className={annual ? 'of-plan of-plan-featured' : 'of-plan'}>
            <h3>{name}</h3>
            <p className="of-plan-price">{monthly}</p>
            {annual && <p className="of-plan-annual">or {annual}</p>}
            <ul>{features.map(feature => <li key={feature}><Check size={16} aria-hidden="true" />{feature}</li>)}</ul>
          </article>
        ))}
      </div>
      <p className="of-pricing-note">Upcoming US pricing in USD. Stores will show local prices and available offers.</p>
    </div>
  </section>;
}
