import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { analyticsEnabledInBuild } from '@/lib/analytics';

type Counts = Record<string,number>;
type Data = {
  enabled:boolean; since:string|null; registered:number; discipline:number;
  classSelected:number; completed:number; activated:number; synced:number;
  actions:Counts; faultTotals:Counts;
  faults:{bucket:string;device:string;category:string;hits:number}[];
  recent:{logged_at:string;device:string;stage:string;plan:string}[];
};
const devices:Record<string,string> = {ios:'Apple',android:'Android',web:'Web'};
const plans:Record<string,string> = {pro_month:'Pro monthly',pro_year:'Pro annual',factory:'Factory',sportsman:'Sportsman'};
const outcomes:Record<string,string> = {
  view:'Plan screen shown',select:'Plan selected',attempt:'Checkout requested',sent:'Sent to store',
  cancelled:'Canceled in store',pending:'Awaiting confirmation',returned:'Store returned success',existing:'Existing access',
};
const faults:Record<string,string> = {
  unavailable_error:'Mobile checkout unavailable for 10 seconds',
  plans_error:'Membership lookup failed',preflight_error:'Account or checkout check failed',
  catalog_error:'Plan lookup failed',store_error:'Store request failed',timeout:'Store timed out',
  verification_error:'Verification failed after store response',
};
const time = (s:string) => new Date(s).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const panel='rounded-2xl border border-slate-700 bg-slate-900 p-4 space-y-3';
const hint='text-xs leading-relaxed text-slate-400';
function Line({label,n}:{label:string;n:number|string}) {
  return <div className="flex justify-between items-baseline gap-3 text-sm"><span>{label}</span><strong className="text-sky-300">{n}</strong></div>;
}
export default function CheckoutDiagnostics({start,end}:{start:string;end:string}) {
  const [data,setData]=useState<Data|null>();
  useEffect(()=>{
    let live=true;
    void (async()=>{
      try {
        const r=await supabase.rpc('of_checkout_report',{first_day:start,last_day:end});
        if(live) setData(r.error ? null : r.data as Data);
      } catch { if(live) setData(null); }
    })();
    return ()=>{live=false;};
  },[start,end]);
  if (!data) return <p role="status">{data===null?'Checkout report unavailable. Use refresh to retry.':'Loading checkout diagnostics…'}</p>;
  const total=Object.values(data.faultTotals).reduce((a,b)=>a+b,0);
  const dayPT=(d:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(d);
  const covered=data.since && end>=dayPT(new Date(data.since)) && end>=dayPT(new Date(Date.now()-30*86400000));
  const funnel:[string,number][]=[['Verified signups',data.registered],['Discipline saved',data.discipline],['Class saved',data.classSelected],['Signup complete',data.completed],['Trial or paid start',data.activated]];
  return <div className="space-y-4">
    <section className={panel}>
      <h2 className="font-bold">Signup progress</h2>
      <p className={hint}>Accounts created in this period. Steps reflect current saved progress. Starts require a verified subscription beginning in the period.</p>
      {funnel.map(([label,n])=><div key={label}>
        <Line label={label} n={data.registered ? n+' · '+Math.round(100*n/data.registered)+'%' : '—'}/>
        <div className="mt-1 h-1 rounded bg-slate-700"><div className="rounded h-full bg-sky-400" style={{width:100*n/Math.max(1,data.registered)+'%'}}/></div>
      </div>)}
      <Line label="Accounts with billing checks" n={data.synced}/>
      <p className={hint}>Checks include restores and refreshes. A saved plan step alone cannot establish a checkout attempt.</p>
    </section>
    <section className={panel}>
      <div className="flex justify-between gap-2"><h2 className="font-bold">Checkout errors</h2>
        <span className={total?'font-bold text-amber-300':'text-slate-300'}>{covered || total ? total+' reported' : 'No coverage'}</span></div>
      <p className={hint}>{data.enabled?'Collection on':'Collection off'}{data.since?' · Started '+time(data.since)+' PT':''}. Last 30 days only. Counts include retries from updated apps. Offline failures may be missing.</p>
      {(covered || total>0) && Object.entries(devices).map(([key,name])=><Line key={key} label={name} n={data.faultTotals[key]??0}/>)}
      {!!data.faults.length && <div><p className={hint}>Latest 30 groups · 15-minute windows · PT</p>
        {data.faults.map((x,i)=><div key={i} className="border-t border-slate-700 mt-2 pt-2">
          <p className={hint}>{time(x.bucket)} · {devices[x.device]}</p>
          <Line label={faults[x.category]} n={x.hits}/>
        </div>)}</div>}
    </section>
    <section className={panel}>
      <h2 className="font-bold">Opt-in checkout activity</h2>
      {!analyticsEnabledInBuild() && <p className="text-sm text-amber-300">Optional analytics is off in this build. Taps and cancellations are unavailable.</p>}
      <p className={hint}>Distinct participating accounts per step, including returning users. Steps can overlap. Sent to store confirms a request only. Store visibility is unknown. Client signals are separate from verified starts.</p>
      {!Object.keys(data.actions).length ? <p className="text-sm">No opt-in data for this period.</p> :
        Object.entries(outcomes).map(([k,label])=><Line key={k} label={label} n={data.actions[k]??'—'}/>)}
      {!!data.recent.length && <details><summary className="cursor-pointer text-sm font-semibold text-sky-300">Latest 30 actions · PT</summary>
        {data.recent.map((x,i)=><div key={i} className="border-t border-slate-700 mt-2 pt-2">
          <p className={hint}>{time(x.logged_at)} · {devices[x.device]} · {plans[x.plan]}</p>
          <p className="text-sm">{outcomes[x.stage]}</p></div>)}
      </details>}
    </section>
  </div>;
}
