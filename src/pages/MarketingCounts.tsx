import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const choice = 'of_public_counts_v1';
function preference() {
  try { return localStorage.getItem(choice) || (localStorage.getItem('onlyfast_analytics_consent_v1') === 'denied' ? 'no' : 'ask'); } catch { return 'ask'; }
}
export function originGroup(ref: string, source: string) {
  let host = '';
  try { host = new URL(ref).hostname; } catch { /* direct */ }
  const names = ['Facebook','Instagram','Google','YouTube','Tulsa'];
  return names.find(n => source.toLowerCase() === n.toLowerCase()) ||
    names.find(n => host === n.toLowerCase()+'.com' || host.endsWith('.'+n.toLowerCase()+'.com')) ||
    (source || host ? 'Other' : 'Direct');
}
export default function MarketingCounts() {
  const [mode, setMode] = useState(preference);
  const [open, setOpen] = useState(mode === 'ask');
  useEffect(() => {
    const change = () => setMode(preference());
    window.addEventListener('storage',change);
    return () => window.removeEventListener('storage',change);
  }, []);
  useEffect(() => {
    if (mode !== 'yes' || !['onlyfast.app','www.onlyfast.app'].includes(location.hostname)) return;
    const query = new URLSearchParams(location.search);
    const src = originGroup(document.referrer, query.get('utm_source') || '');
    const campaign = query.get('utm_campaign');
    const tag = /^tulsa(?:[-_]?2027|27)?$/i.test(campaign || '') || src === 'Tulsa' ? 'Tulsa' : campaign ? 'Other' : 'Untagged';
    function hit(kind: string) {
      void Promise.resolve(supabase.rpc('of_marketing_hit',{src,tag,kind})).catch(()=>{});
    }
    const timer = window.setTimeout(() => {
      hit('View');
      try {
        const key = 'of_visit_'+src+'_'+tag;
        if (Date.now()-Number(sessionStorage.getItem(key)||0)>1800000) hit('Visit');
        sessionStorage.setItem(key,String(Date.now()));
      } catch { hit('Visit'); }
    },0);
    function clicked(e: MouseEvent) {
      if (!(e.target instanceof Element)) return;
      if (e.target.closest('.of-video-frame button')) return hit('Video');
      const link = e.target.closest('a');
      if (!link) return;
      if (link.hostname==='apps.apple.com') hit('Apple');
      else if (link.hostname==='play.google.com') hit('Google Play');
      else if (link.hash==='#pricing') hit('Pricing');
      else if (link.pathname==='/login') hit('Login');
    }
    document.addEventListener('click',clicked,true);
    return () => { clearTimeout(timer); document.removeEventListener('click',clicked,true); };
  },[mode]);
  function choose(next: string) {
    try { localStorage.setItem(choice,next); } catch { /* session only */ }
    setMode(next); setOpen(false);
  }
  return <>
    <button type="button" style={{color:'inherit',textDecoration:'underline'}} onClick={()=>setOpen(true)}>Visitor privacy</button>
    {open && <aside aria-label="Optional visitor counts" style={{position:'fixed',bottom:14,left:'4%',zIndex:70,maxWidth:390,width:'92%',padding:16,borderRadius:14,background:'#101a28',color:'white',font:'14px/1.5 system-ui',boxShadow:'0 6px 32px #0006'}}>
      Allow OnlyFast to count visits, referral sources, campaigns and clicks on this page? Optional. Change this in Visitor privacy.
      <div style={{display:'flex',gap:10,marginTop:10}}>{['Decline','Allow'].map((s,i)=><button type="button" key={s} onClick={()=>choose(i?'yes':'no')} style={{flex:1,padding:10,border:'1px solid #55d5ff',borderRadius:8,color:'white'}}>{s}</button>)}</div>
    </aside>}
  </>;
}
