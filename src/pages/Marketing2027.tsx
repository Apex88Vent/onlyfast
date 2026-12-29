import ProTrialOffer from '@/components/ProTrialOffer';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight, BarChart3, BookOpen, CalendarDays, Route, ScanLine, Sparkles, Check,
  ClipboardCheck, Wrench, Share2, Facebook, Instagram, Youtube, Smartphone, Play, Infinity as Unlimited,
} from 'lucide-react';
import { channelUrl, marketing, storeLinks, videoId, type ProOffer } from './marketingConfig';
import GForcePreview from './GForcePreview';

function enrollmentDestination() {
  if (typeof navigator === 'undefined') return '#promo-mobile-stores';
  if (/Android/i.test(navigator.userAgent)) return storeLinks.google;
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return storeLinks.apple;
  return '#promo-mobile-stores';
}

export function Promotion({ festive, offer, accepting, existingOnly, children }: {
  festive: boolean; offer: ProOffer; accepting: boolean; existingOnly: boolean; children: ReactNode;
}) {
  const { christmas, pro } = marketing;
  const enrolling = accepting && offer === pro;
  const destination = enrolling ? enrollmentDestination() : null;
  const store = destination?.startsWith('https:');
  return <aside id="pro-offer" className="of-container of-promo" aria-labelledby="of-promo-title">
    <div>
      <p className="of-eyebrow">{festive ? christmas.label : pro.label}</p>
      <h2 id="of-promo-title" className={enrolling ? 'of-lock' : undefined}>{enrolling ? offer.price : offer.headline}</h2>
      {!enrolling && <p className="of-lock">{offer.price}</p>}
      <p>{offer.description}</p>
      {enrolling && <p className="of-promo-benefit">{pro.benefit}<br />{pro.trackTrace}</p>}
    </div>
    <div className="of-promo-action" role="group" aria-labelledby="of-lock-title">
      {destination ? <a id="lock-in-your-price" href={destination} target={store ? '_blank' : undefined}
        rel={store ? 'noopener noreferrer' : undefined} className="of-button of-button-primary">
        <span id="of-lock-title">{offer.action}</span><ArrowRight size={17} aria-hidden="true" />
      </a> : <strong id="of-lock-title"><Smartphone size={20} aria-hidden="true" />{existingOnly ? 'Already on Pro?' : offer.action}</strong>}
      {!store && <div id="promo-mobile-stores">{children}</div>}
      {accepting && <p>{pro.storePrices.map(price => <span key={price}>{price}</span>)}</p>}
      {offer.terms && <small>{offer.terms}</small>}
    </div>
  </aside>;
}

export function PromoVideo({ id, campaign = marketing.video }: {
  id: string;
  campaign?: { title: string; heading: string; urlOrId: string; thumbnail?: string };
}) {
  const [playing, setPlaying] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const video = campaign;
  const thumbnail = (id === videoId(video.urlOrId) && video.thumbnail) || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  useEffect(() => { if (playing) frame.current?.focus(); }, [playing]);

  return <section className="of-container of-video" aria-labelledby="of-video-title">
    <h2 id="of-video-title">{video.heading}</h2>
    <div className="of-video-frame">
      {playing ? <iframe ref={frame} src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`}
        title={video.title} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
        onError={() => setPlaying(false)}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen width="1280" height="720" /> :
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Play ${video.title}`}>
          <img src={thumbnail} alt="" loading="lazy" width="640" height="480"
            onError={({ currentTarget }) => {
              const fallback = '/marketing/onlyfast-garage-1280.webp';
              if (!currentTarget.src.endsWith(fallback)) currentTarget.src = fallback;
            }} />
          <span className="of-video-play" aria-hidden="true"><Play size={32} fill="currentColor" /></span>
        </button>}
    </div>
    <a className="of-button of-button-outline" href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">
      Watch on YouTube <ArrowRight size={14} aria-hidden="true" />
    </a>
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
  { name: 'Factory', monthly: '14.99' },
  { name: 'Pro', monthly: '7.99', annual: '60' },
  { name: 'Sportsman', monthly: '4.99' },
];
const comparison = [
  ['Car classes', 'Unlimited', '1', '1'],
  ['Active base setups', 'Unlimited', 'Unlimited', '2'],
  ['Active race setups', 'Unlimited', 'Unlimited', '5'],
  ['Editing window', 'Unlimited', 'Unlimited', '48 hours'],
  ['Timing scans', 'Unlimited', 'Unlimited', '2'],
  ['Setup Assist', 'Unlimited', 'Unlimited', '1'],
  ['Track Trace (beta)', true, true, false],
  ['Ad-free', true, true, true],
] as const;

function Benefit({ value }: { value: string | boolean }) {
  if (value === 'Unlimited') return <><Unlimited size={22} aria-hidden="true" /><span className="sr-only">Unlimited</span></>;
  if (typeof value === 'string') return <>{value}</>;
  return value ? <><Check aria-hidden="true" size={19} /><span className="sr-only">Yes</span></> : <>No</>;
}

function Price({ plan }: { plan: typeof plans[number] }) {
  return <div className="of-matrix-plan">
    <span className="of-plan-recommendation">{plan.annual && 'Recommended'}</span>
    <strong>{plan.name}</strong>
    <span className="of-rate">${plan.monthly}<small>/month</small></span>
    <span className="of-plan-annual">{plan.annual && <>or ${plan.annual}/year<small>Save ≈37%</small></>}</span>
  </div>;
}

export function MarketingMemberships({ offer, launch }: { offer: ProOffer | null; launch: boolean }) {
  return <section id="pricing" className="of-section of-pricing" aria-labelledby="of-pricing-title">
    <div className="of-container">
      <p className="of-eyebrow">{launch ? '2027 MEMBERSHIPS' : 'COMING IN 2027 · MEMBERSHIPS'}</p>
      <div className="of-section-heading">
        <h2 id="of-pricing-title">Built for every level of racing.</h2>
      </div>
      {launch && <div style={{marginBottom:'1.25rem'}}><ProTrialOffer /></div>}
      <table className="of-matrix" aria-label={launch ? '2027 membership comparison' : 'Upcoming 2027 membership comparison'} aria-describedby="of-pricing-terms">
        <colgroup><col className="of-feature-column" /><col span={3} /></colgroup>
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
      <p id="of-pricing-terms" className="of-pricing-note">
        Sportsman timing scans and Setup Assist allowances are per race weekend.<br />
        USD. Savings vs. 12 monthly payments. Store prices and offers vary.
      </p>
      {offer && <a className="of-reminder" href={offer === marketing.pro ? '#lock-in-your-price' : '#pro-offer'}>
        {offer.reminder} <ArrowRight size={18} aria-hidden="true" />
      </a>}
    </div>
  </section>;
}
