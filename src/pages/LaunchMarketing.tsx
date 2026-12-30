import { useEffect, useState } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { ArrowLeft, ArrowRight, Check, Copy, Gift } from 'lucide-react';
import { launchMarketing, publishedDrivers, tulsaOfferVisible, type Ambassador } from './launchContent';
import './launch-marketing.css';

function TulsaCode({ code }: { code: string }) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!status) return;
    const reset = window.setTimeout(() => setStatus(''), 3000);
    return () => window.clearTimeout(reset);
  }, [status]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('Copied');
    } catch {
      setStatus('Select code to copy');
    }
  }
  return <span className="of-code">
    <strong>{code}</strong>
    <button type="button" onClick={copy} aria-label={`Copy offer code ${code}`}>
      {status === 'Copied' ? <Check aria-hidden="true" size={16} /> : <Copy aria-hidden="true" size={16} />}
    </button>
    <span role="status">{status}</span>
  </span>;
}

export function TulsaBanner({ review }: { review: boolean }) {
  const { tulsa } = launchMarketing;
  if (!tulsa.enabled) return null;
  return <aside className="of-tulsa" aria-labelledby="of-tulsa-title">
    <div className="of-container of-tulsa-sponsors">
      <img className="of-shootout-logo" src="/marketing/tulsa-shootout.png" width="400" height="136"
        alt="Hyper Racing Tulsa Shootout powered by NOS Energy Drink" />
      <div className="of-tulsa-copy">
        <h2 id="of-tulsa-title">Proud sponsor of the 2027 Tulsa Shootout</h2>
        <p>Catch our commercials throughout the week and give us a shoutout during the <strong>“OnlyFast Caution”</strong>!</p>
      </div>
      <div className="of-bb">
        <img src="/marketing/bb-micros.webp" alt="B&B Race Chassis" width="90" height="90" />
        <p>Proud supporter of <strong>B&amp;B Micros</strong> during the Shootout!</p>
      </div>
    </div>
    {tulsaOfferVisible(review) && <div className="of-tulsa-special">
      <div className="of-container">
        <span className="of-tulsa-label"><Gift size={18} aria-hidden="true" />Tulsa Shootout special</span>
        <strong>Get your first month of Pro free</strong>
        <span className="of-redeem"><span>Use code</span> <TulsaCode code={tulsa.code} /> <span>in the OnlyFast app.</span></span>
      </div>
      <div className="mx-auto mt-2 max-w-2xl px-5 text-sm leading-5">
        <p>Sign in to OnlyFast and tap <strong>Have a promo code?</strong> on the plan screen.</p>
        <p><strong>iPhone</strong> · Redeem in the App Store, then return to OnlyFast and tap Restore Purchases.</p>
        <p><strong>Android</strong> · Open Pro Monthly, tap your Google Play payment method and choose Redeem code. Enter <strong>{tulsa.code}</strong> and check for 30 days free before subscribing.</p>
      </div>
      <small>New Pro Monthly subscribers only. Through Jan 31, 2027 while codes last. One month on Apple or 30 days on Google Play, then $7.99/month US unless canceled. Replaces the two-week trial.</small>
    </div>}
  </aside>;
}

export function AmbassadorCarousel({ drivers }: { drivers: Ambassador[] }) {
  const entries = publishedDrivers(drivers);
  const [viewport, carousel] = useEmblaCarousel({
    watchDrag: entries.length > 1,
    breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } },
  });
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!carousel) return;
    const update = () => setIndex(carousel.selectedScrollSnap());
    update();
    carousel.on('select', update).on('reInit', update);
    return () => { carousel.off('select', update).off('reInit', update); };
  }, [carousel]);
  if (!entries.length) return null;
  const multiple = entries.length > 1;
  const active = entries[index] ?? entries[0];
  return <section className="of-container of-drivers" aria-label="OnlyFast ambassadors"
    aria-roledescription={multiple ? 'carousel' : undefined}
    onKeyDown={event => {
      if (!multiple || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === 'ArrowLeft') carousel?.scrollPrev();
      else if (event.key === 'ArrowRight') carousel?.scrollNext();
      else return;
      event.preventDefault();
    }}>
    <div className="of-driver-window" ref={viewport}>
      <div className="of-driver-track">
        {entries.map(driver => (
          <figure key={driver.photo + driver.name} className="of-driver" aria-hidden={driver !== active}>
            <img src={driver.photo} alt={driver.alt} loading="lazy" width={driver.width} height={driver.height}
              className={driver.width > driver.height ? 'of-driver-landscape' : undefined} />
            <figcaption>
              <p className="of-eyebrow">ONLYFAST AMBASSADORS</p>
              <blockquote>“{driver.quote}”</blockquote>
              <strong>{driver.name}</strong>
              <p>{driver.description}</p>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
    {multiple && <div className="of-driver-controls">
      <button type="button" aria-label="Previous driver" aria-disabled={index === 0} onClick={() => carousel?.scrollPrev()}>
        <ArrowLeft size={20} aria-hidden="true" />
      </button>
      <span aria-live="polite" aria-atomic="true"><span className="sr-only">{active.name}, driver </span>{index + 1} / {entries.length}</span>
      <button type="button" aria-label="Next driver" aria-disabled={index === entries.length - 1} onClick={() => carousel?.scrollNext()}>
        <ArrowRight size={20} aria-hidden="true" />
      </button>
    </div>}
  </section>;
}
