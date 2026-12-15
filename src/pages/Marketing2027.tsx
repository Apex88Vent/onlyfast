import type { ReactNode } from 'react';
import {
  ArrowRight, BarChart3, BookOpen, CalendarDays, Route, ScanLine, Sparkles, Check,
  ClipboardCheck, Wrench, Share2, Facebook, Instagram, Youtube, Smartphone, Infinity as Unlimited,
} from 'lucide-react';
import { channelUrl, marketing, type ProOffer } from './marketingConfig';
import GForcePreview from './GForcePreview';

export function Promotion({ festive, offer, accepting, existingOnly, children }: {
  festive: boolean; offer: ProOffer; accepting: boolean; existingOnly: boolean; children: ReactNode;
}) {
  const { christmas, pro } = marketing;
  const copy = festive ? christmas : { label: pro.label, headline: offer.headline };
  return <aside id="pro-offer" className="of-container of-promo" aria-labelledby="of-promo-title">
    <div>
      <p className="of-eyebrow">{copy.label}</p>
      <h2 id="of-promo-title">{copy.headline}</h2>
      {festive && <p>{christmas.intro}</p>}
      <p className="of-lock">{offer.price}</p>
      <p>{offer.description}</p>
    </div>
    <div className="of-promo-action" role="group" aria-labelledby="of-lock-title">
      <strong id="of-lock-title"><Smartphone size={20} aria-hidden="true" />{existingOnly ? 'Already on Pro?' : offer.action}</strong>
      {children}
      {accepting && <p>{pro.storePrices.map(price => <span key={price}>{price}</span>)}</p>}
      {offer.terms && <small>{offer.terms}</small>}
    </div>
  </aside>;
}

export function PromoVideo({ id }: { id: string }) {
  return <section className="of-container of-video" aria-label={marketing.video.title}>
    <iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title={marketing.video.title}
      loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
      allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
    <a className="of-button of-button-primary" href="#download">Download OnlyFast <ArrowRight aria-hidden="true" size={18} /></a>
  </section>;
}

export function SocialLinks({ compact = false }: { compact?: boolean }) {
  const socials = [
    { name: 'Facebook', icon: Facebook, href: 'https://www.facebook.com/profile.php?id=61570795343961' },
    { name: 'Instagram', icon: Instagram, href: 'https://www.instagram.com/onlyfast.app/' },
    { name: 'YouTube', icon: Youtube, href: channelUrl(marketing.youtubeChannel) },
  ];
  return <div className="of-social-links">
    {socials.map(({ name, icon: Icon, href }) => href && (
      <a key={name} href={href} target="_blank" rel="noopener noreferrer" aria-label={`OnlyFast on ${name} (opens in a new tab)`}>
        <Icon aria-hidden="true" size={22} />{!compact && name}
      </a>
    ))}
  </div>;
}

const toolkit = [
  ['Scan Timing', ScanLine], ['Performance Analytics', BarChart3], ['Race Schedule', CalendarDays],
  ['Race Preparation', ClipboardCheck], ['Parts Reference', Wrench], ['Setup Sharing', Share2],
] as const;

export function MarketingFeatures() {
  return <section id="features" className="of-section of-features" aria-labelledby="of-features-title">
    <div className="of-container">
      <div className="of-section-heading">
        <h2 id="of-features-title">Everything you need to go faster.</h2>
      </div>
      <div className="of-highlight-grid">
        <article className="of-highlight">
          <div className="of-highlight-icon"><BookOpen size={27} aria-hidden="true" /></div>
          <h3>Setup Notebook</h3>
          <p>Record, refine and compare your setups.</p>
        </article>
        <article className="of-highlight">
          <div className="of-highlight-icon"><Sparkles size={27} aria-hidden="true" /></div>
          <h3>Setup Assist</h3>
          <p>AI-powered adjustments based on your car and driver feedback.</p>
        </article>
        <article className="of-highlight of-trace">
          <div>
            <div className="of-highlight-icon"><Route size={27} aria-hidden="true" /></div>
            <h3>Track Trace <span className="of-trace-launch">2027 Beta</span></h3>
            <p>GPS telemetry that connects your driving to your setup.</p>
            <ul>{['Lap Times', 'Racing Lines', 'G-Forces', 'Sectors', 'Speed', 'Track Mapping', 'Optimum Laps']
              .map(label => <li key={label}>{label}</li>)}</ul>
          </div>
          <GForcePreview />
        </article>
      </div>
      <div className="of-campaign-toolkit">
        {toolkit.map(([title, Icon]) => (
          <article className="of-feature" key={title}>
            <Icon size={22} aria-hidden="true" /><h3>{title}</h3>
          </article>
        ))}
      </div>
    </div>
  </section>;
}

// Display only. Matches subscription2027Catalog and tierLimits on develop/onlyfast-2027.
const plans = [
  { name: 'Sportsman', monthly: '4.99' },
  { name: 'Pro', monthly: '7.99', annual: '60' },
  { name: 'Factory', monthly: '14.99' },
];
const comparison = [
  ['Car classes', '1', '1', 'Unlimited'],
  ['Active base setups', '2', 'Unlimited', 'Unlimited'],
  ['Active race-weekend saves', '5', 'Unlimited', 'Unlimited'],
  ['Editing window', '48 hours', 'Unlimited', 'Unlimited'],
  ['Timing scans per race weekend', '2', 'Unlimited', 'Unlimited'],
  ['Setup Assist per race weekend', '1', 'Unlimited', 'Unlimited'],
  ['Track Trace (beta)', false, true, true],
  ['Ad-free', true, true, true],
] as const;

function Benefit({ value }: { value: string | boolean }) {
  if (value === 'Unlimited') return <><Unlimited size={22} aria-hidden="true" /><span className="sr-only">Unlimited</span></>;
  if (typeof value === 'string') return <>{value}</>;
  return value ? <><Check aria-hidden="true" size={19} /><span className="sr-only">Yes</span></> : <>No</>;
}

function Price({ plan }: { plan: typeof plans[number] }) {
  return <>
    <strong>{plan.name}</strong>
    <span className="of-rate">${plan.monthly}<small>/month</small></span>
    {plan.annual && <span className="of-plan-annual">or ${plan.annual}/year · Save ≈37%</span>}
  </>;
}

export function MarketingMemberships({ offer }: { offer: ProOffer | null }) {
  return <section id="pricing" className="of-section of-pricing" aria-labelledby="of-pricing-title">
    <div className="of-container">
      <p className="of-eyebrow">COMING IN 2027 · MEMBERSHIPS</p>
      <div className="of-section-heading">
        <h2 id="of-pricing-title">Built for every level of racing.</h2>
      </div>
      <table className="of-matrix" aria-label="Upcoming 2027 membership comparison">
        <thead><tr>
          <th scope="col"><span className="of-legend"><Unlimited size={22} aria-hidden="true" /> Unlimited</span></th>
          {plans.map(plan => <th key={plan.name} scope="col"><Price plan={plan} /></th>)}
        </tr></thead>
        <tbody>{comparison.map(([label, ...values]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {values.map((value, i) => <td key={plans[i].name}><Benefit value={value} /></td>)}
          </tr>
        ))}</tbody>
      </table>
      <div className="of-mobile-plans">
        {plans.map((plan, i) => (
          <article key={plan.name} className={plan.annual ? 'of-plan of-plan-featured' : 'of-plan'}>
            <h3><Price plan={plan} /></h3>
            {i === 0 ? (
              <dl>{comparison.map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd><Benefit value={value} /></dd></div>
              ))}</dl>
            ) : (
              <ul>{(plan.annual
                ? ['1 car class', 'Unlimited base setups, race-weekend saves and editing',
                  'Unlimited timing scans and Setup Assist', 'Track Trace (beta)', 'Ad-free']
                : ['Unlimited car classes', 'Everything in Pro', 'Ad-free']
              ).map(item => <li key={item}><Check size={18} aria-hidden="true" />{item}</li>)}</ul>
            )}
          </article>
        ))}
      </div>
      <p className="of-pricing-note">USD. Savings vs. 12 monthly payments. Store prices and offers vary.</p>
      {offer && <a className="of-reminder" href="#pro-offer">{offer.reminder} <ArrowRight size={18} aria-hidden="true" /></a>}
    </div>
  </section>;
}
