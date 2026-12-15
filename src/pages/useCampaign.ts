import { useEffect, useState } from 'react';
import { campaignAt, marketing, verifiedProtection } from './marketingConfig';

const verified = verifiedProtection(
  import.meta.env.VITE_ONLYFAST_2027_MARKETING,
  import.meta.env.VITE_ONLYFAST_2027_PROMOTION,
);
const config = {
  ...marketing,
  christmas: {
    ...marketing.christmas,
    enabled: marketing.christmas.enabled && import.meta.env.VITE_ONLYFAST_CHRISTMAS_THEME !== 'false',
  },
  video: {
    ...marketing.video,
    urlOrId: import.meta.env.VITE_ONLYFAST_PROMO_VIDEO ?? marketing.video.urlOrId,
  },
};

export function useCampaign() {
  const [now, setNow] = useState(Date.now);
  const campaign = campaignAt(now, verified, config);
  const { nextChange } = campaign;
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      if (Number.isFinite(nextChange) && nextChange > current) {
        // Browsers cap timer delays. Recheck long campaigns and sleeping tabs.
        timer = window.setTimeout(refresh, Math.min(nextChange - current, 86_400_000));
      }
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [nextChange]);
  return campaign;
}
