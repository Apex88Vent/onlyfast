import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, type LinkProps } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Gauge,
  Gift,
  Menu,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { Promotion, PromoVideo, SocialLinks, MarketingFeatures, MarketingMemberships } from './Marketing2027';
import { useCampaign } from './useCampaign';
import { storeLinks } from './marketingConfig';
import { AmbassadorCarousel, TulsaBanner } from './LaunchMarketing';
import { ambassadors, launchMarketing } from './launchContent';
import MarketingCounts from './MarketingCounts';
import './public-home.css';
import './christmas.css';

const sections = ['Features', 'Pricing', 'Download'];

function StoreBadges() {
  return (
    <div className="of-store-badges">
      <a
        href={storeLinks.apple}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Download OnlyFast on the Apple App Store"
      >
        <img
          src="/marketing/app-store.svg"
          alt="Download on the App Store"
          width="120"
          height="40"
          loading="lazy"
        />
      </a>
      <a
        href={storeLinks.google}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Get OnlyFast on Google Play"
      >
        <img
          className="of-google-play-badge"
          src="/marketing/google-play.png"
          alt="Get it on Google Play"
          width="646"
          height="250"
          loading="lazy"
        />
      </a>
    </div>
  );
}

// Standalone review has no app router. Keep the existing live app destinations.
function ReviewLink({ to, ...props }: LinkProps) {
  return <a href={new URL(String(to), 'https://onlyfast.app').href} {...props} />;
}

export default function PublicHome({ review = false }: { review?: boolean }) {
  const launch = review || import.meta.env.ONLYFAST_2027_RELEASE;
  const SiteLink = review ? ReviewLink : Link;
  const { festive, offer, accepting, existingOnly, video } = useCampaign(launch);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [menuOpen]);
  return (
    <div className={`of-public of-campaign${launch ? ' of-launch' : festive ? ' of-christmas' : ''}`}>
      {/* Keep browser theme hints scoped to this page, including in-app navigation. */}
      {typeof document !== 'undefined' && createPortal(<>
        <meta name="color-scheme" content="only light" />
        <meta name="theme-color" content="#f3f6fa" />
      </>, document.head)}
      {festive && <div className="of-snowfall" aria-hidden="true"><span /></div>}
      <a className="of-skip" href="#main-content">
        Skip to content
      </a>
      <header className="of-header">
        <div className="of-container of-header-inner">
          <SiteLink to="/" className="of-logo" aria-label="OnlyFast homepage">
            <img src="/onlyfast-logo.png" alt="OnlyFast" width="180" height="66" />
          </SiteLink>
          <nav className="of-desktop-nav" aria-label="Main navigation">
            {sections.map((section) => (
              <a key={section} href={`#${section.toLowerCase()}`}>
                {section}
              </a>
            ))}
          </nav>
          <SiteLink className="of-login" to="/login">
            Login
          </SiteLink>
          <button
            ref={menuButton}
            className="of-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="of-mobile-navigation"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
        {menuOpen && (
          <nav id="of-mobile-navigation" className="of-mobile-nav" aria-label="Mobile navigation">
            {sections.map((section) => (
              <a
                key={section}
                href={`#${section.toLowerCase()}`}
                onClick={() => setMenuOpen(false)}
              >
                {section}
              </a>
            ))}
            <SiteLink to="/login">
              Login
            </SiteLink>
          </nav>
        )}
      </header>

      <main id="main-content" tabIndex={-1}>
        {launch && <TulsaBanner review={review} />}
        <section className="of-hero" aria-labelledby="of-hero-title">
          <div className="of-hero-lines" aria-hidden="true" />
          <div className="of-container of-hero-grid">
            <div className="of-hero-copy">
              <div className="of-hero-intro">
                <p className="of-eyebrow"><span /> NEW FOR 2027</p>
                <h1 id="of-hero-title">The Next Generation <span>of OnlyFast.</span></h1>
              </div>
              <div className="of-hero-details">
                <p className="of-hero-description">
                  More tools. More data. More speed.
                </p>
                <div className="of-actions">
                  <SiteLink to="/app" className="of-button of-button-primary">
                    Launch Web App <ArrowRight size={19} aria-hidden="true" />
                  </SiteLink>
                  <a href="#features" className="of-button of-button-outline">
                    Explore Features <ArrowDown size={17} aria-hidden="true" />
                  </a>
                </div>
                <p className="of-hero-note">
                  Setups. AI assistance. GPS telemetry. One app.
                </p>
                {offer && <a className="of-offer-link" href="#pro-offer">
                  <Gift size={19} aria-hidden="true" /> {accepting ? <>{offer.price} · {offer.action}</> : offer.reminder} <ArrowRight size={16} aria-hidden="true" />
                </a>}
              </div>
            </div>
            <div className="of-hero-visual">
              <img
                className="of-garage-lineup"
                src="/marketing/onlyfast-garage-portrait-800.webp"
                srcSet="/marketing/onlyfast-garage-portrait-480.webp 480w, /marketing/onlyfast-garage-portrait-800.webp 800w, /marketing/onlyfast-garage-portrait-1122.webp 1122w"
                sizes="(max-width: 760px) 100vw, (max-width: 980px) 60vw, (max-width: 1296px) 54vw, 640px"
                alt="OnlyFast blue, white, and gray winged sprint car, stock car, and Formula 4 car together in a garage"
                width="1122"
                height="1402"
                fetchPriority="high"
              />
            </div>
          </div>

        </section>

        {video && <PromoVideo id={video} key={video} campaign={launch ? launchMarketing.video : undefined} />}

        <div className="of-discipline-strip" aria-label="Racing disciplines">
          <div className="of-container">
            <strong>DIRT OVAL</strong>
            <i aria-hidden="true">/</i>
            <strong>PAVEMENT OVAL</strong>
            <i aria-hidden="true">/</i>
            <strong>ROAD RACING</strong>
          </div>
        </div>

        {launch && <AmbassadorCarousel drivers={ambassadors} />}
        {offer && <Promotion festive={festive} offer={offer} accepting={accepting} existingOnly={existingOnly}>
          {existingOnly ? <SiteLink className="of-button of-button-primary" to="/app">{offer.action}</SiteLink> : <StoreBadges />}
        </Promotion>}
        <MarketingFeatures />
        <MarketingMemberships offer={offer} launch={launch} />

        <section
          id="download"
          className="of-section of-download"
          aria-labelledby="of-download-title"
        >
          <div className="of-container of-download-grid">
            <div>
              <h2 id="of-download-title">
                IN THE SHOP.
                <br />
                IN THE PITS.
                <br />
                <span>IN YOUR POCKET.</span>
              </h2>
              <p>
                Your entire race weekend. Wherever you go.
              </p>
              <StoreBadges />
              <SiteLink className="of-download-web" to="/app">
                Launch Web App{' '}
                <ArrowRight size={16} aria-hidden="true" />
              </SiteLink>
            </div>
            <div className="of-download-art" aria-hidden="true">
              <div className="of-phone">
                <div className="of-phone-camera" />
                <div className="of-phone-brand">
                  <img src="/onlyfast-logo.png" alt="" width="145" height="53" />
                </div>
                <span className="of-phone-kicker">YOUR RACE DAY TOOLKIT</span>
                <Smartphone size={39} strokeWidth={1.1} />
                <strong>
                  READY WHEN
                  <br />
                  YOU ARE.
                </strong>
                <div className="of-phone-tiles">
                  <span>
                    <BookOpen size={18} />
                    SETUPS
                  </span>
                  <span>
                    <CalendarDays size={18} />
                    SCHEDULE
                  </span>
                  <span>
                    <Gauge size={18} />
                    TIMING
                  </span>
                  <span>
                    <Sparkles size={18} />
                    ASSIST
                  </span>
                </div>
                <small>WEB · iOS · ANDROID</small>
              </div>
            </div>
          </div>
        </section>
        <section className="of-container of-social" aria-labelledby="of-social-title">
          <div>
            <h2 id="of-social-title">Follow the Fast.</h2>
            <p>Racing. Updates. Behind the scenes.</p>
          </div>
          <SocialLinks />
        </section>
      </main>

      <footer id="site-footer" className="of-footer">
        <div className="of-container">
          <div className="of-footer-main">
            <div>
              <SiteLink to="/" aria-label="OnlyFast homepage">
                <img src="/onlyfast-logo.png" alt="OnlyFast" width="170" height="62" />
              </SiteLink>
              <SocialLinks compact />
            </div>
            <nav aria-label="Footer navigation">
              {sections.map((section) => (
                <a key={section} href={`#${section.toLowerCase()}`}>
                  {section}
                </a>
              ))}
              <SiteLink to="/login">Login</SiteLink>
            </nav>
            <a className="of-contact" href="mailto:admin@onlyfast.app">
              LET’S TALK RACING
              <em>
                admin@onlyfast.app <ArrowRight size={16} aria-hidden="true" />
              </em>
            </a>
          </div>
          <div className="of-footer-bottom">
            <span>© {new Date().getFullYear()} OnlyFast. All rights reserved.</span>
            <div>
              {!review && <MarketingCounts />}
              <SiteLink to="/privacy-policy">Privacy Policy</SiteLink>
              <SiteLink to="/terms-of-service">Terms of Service</SiteLink>
              <SiteLink to="/support">Support</SiteLink>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
