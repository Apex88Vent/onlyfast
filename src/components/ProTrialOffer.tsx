import React from 'react';
import { subscription2027Price } from '@/lib/subscription2027Catalog';

export function appleMonthlyPending() {
  return Date.now() < Date.parse('2027-01-01T00:00:00-08:00');
}

export default function ProTrialOffer({interval}:{interval?:'month'|'year'}) {
  const renewal = interval ? subscription2027Price('pro',interval)
    : subscription2027Price('pro','month')+' or '+subscription2027Price('pro','year');
  return <div className="mx-auto w-full max-w-xl rounded-xl bg-[#0B233C] px-3 py-3 text-center" style={{borderBottom:'3px solid #00B6EE'}}>
    <div style={{fontSize:'clamp(1.18rem, 5.6vw, 1.55rem)',fontWeight:900,lineHeight:1.18,letterSpacing:'-.025em',color:'white'}}>
      Try Pro <span style={{color:'#57DFFF'}}>free for 2 weeks</span>
    </div>
    <div className="mt-1 text-xs font-medium leading-relaxed" style={{color:'#E2F3FF'}}>
      {interval!=='year' && appleMonthlyPending() && <strong className="block text-white">Apple monthly trial starts Jan 1, 2027.</strong>}
      Eligible new subscribers only. Then {renewal} USD. Renews automatically unless canceled. Check your store for local terms.
    </div>
  </div>;
}
