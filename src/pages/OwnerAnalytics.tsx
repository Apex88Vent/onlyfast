import CheckoutDiagnostics from '@/components/CheckoutDiagnostics';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Activity, RefreshCw, ChevronLeft } from 'lucide-react';

type Counts = Record<string,number>;
type Report = {
 funnel:Counts; progress:Counts; accounts:number; newAccounts:number; users:number; features:Counts; classes:Counts;
 metrics:Counts; sources:Counts; tulsa:Counts; series:Counts; since:string|null;
 paid:number; trials:number; starts:number; converted:number; nonrenewing:number;
 monthly:number|null; unknown:number; plans:Counts; stores:Counts; events:Counts;
};
const tabs=['Overview','Marketing','App usage','Revenue','Tulsa','Signups','Checkout'];
const pacific = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(new Date());
function shift(date:string,n:number) {
 const d=new Date(date+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10);
}
const panel='rounded-2xl border border-slate-700 bg-slate-900 p-4';
function Rows({title,values}:{title:string;values:Counts}) {
 const rows=Object.entries(values||{}).sort((a,b)=>b[1]-a[1]);
 return <section className={panel}><h2 className="font-bold mb-3">{title}</h2>
 {!rows.length && <p className="text-slate-400">No recorded activity</p>}
 {rows.map(([name,n])=><div className="mb-3" key={name}>
 <div className="flex justify-between gap-3 text-sm"><span className="capitalize break-all">{name.toLowerCase().replace(/_/g,' ')}</span><strong>{n}</strong></div>
 <div className="mt-1 h-1 rounded bg-slate-700"><div className="h-full rounded bg-sky-400" style={{width:100*n/Math.max(1,rows[0][1])+'%'}} /></div>
 </div>)}</section>;
}
function Cards({items}:{items:Record<string,string|number>}) {
 return <div className="grid grid-cols-2 md:grid-cols-4 gap-2">{Object.entries(items).map(([name,value])=>
 <div className={panel} key={name}><div className="text-xs text-slate-300">{name}</div>
 <div className="text-2xl font-bold mt-1 text-sky-300 break-all">{value}</div></div>)}</div>;
}
function Trend({data,start,end}:{data:Counts;start:string;end:string}) {
 if(!data) return null;
 const single=start===end;
 const keys=Array.from({length:single?24:1+Math.round((Date.parse(end)-Date.parse(start))/86400000)},(_,i)=>single?String(i).padStart(2,'0')+':00':shift(start,i));
 const peak=Math.max(1,...Object.values(data));
 return <section className={panel}><h2 className="font-bold">Home requests by {single?'hour':'day'} · PT</h2>
 <div className="flex items-end h-32 mt-2" style={{gap:1}}>{keys.map(k=><div key={k} className="flex-1 bg-sky-400 rounded-t" title={k+' · '+(data[k]||0)} style={{height:100*(data[k]||0)/peak+'%'}} />)}</div>
 <div className="flex justify-between text-xs text-slate-300 mt-2"><span>{keys[0]}</span>Peak {peak}<span>{keys[keys.length-1]}</span></div></section>;
}
export default function OwnerAnalytics() {
 const [tab,setTab]=useState(0),[period,setPeriod]=useState(30),[refresh,setRefresh]=useState(0);
 const today=pacific();
 const [from,setFrom]=useState(shift(today,-29)),[to,setTo]=useState(today);
 const start=period?shift(today,1-period):from,end=period?today:to;
 const valid=!!start && !!end && start<=end && end<=today && Date.parse(end)-Date.parse(start)<=365*86400000;
 const [result,setResult]=useState<{key:string;data:Report|null}|null>(null);
 const key=[start,end,refresh].join('/');
 useEffect(()=>{
   if(!valid) return;
   let live=true;
   const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{
     if(event==='SIGNED_OUT'||event==='SIGNED_IN'){
       if (live) { setResult(null); setRefresh(x=>x+1); }
     }
   });
   async function run(){
     try {
       const {data,error}=await supabase.rpc('of_owner_report',{first_day:start,last_day:end});
       if(live) setResult({key,data:error?null:data as Report});
     } catch { if(live)setResult({key,data:null}); }
   }
   void run();
   return ()=>{live=false; subscription.unsubscribe();};
 },[key,valid]);
 const d=result?.key===key?result.data:null;
 const m=d?.metrics||{}, t=d?.tulsa||{};
 const buttons='rounded-lg px-3 py-2 text-sm font-semibold';
 return <main className="min-h-screen bg-slate-950 text-white" style={{paddingTop:'env(safe-area-inset-top)'}}>
 <div className="max-w-4xl mx-auto px-4 py-6 space-y-4 pb-24">
 <div className="flex items-center justify-between"><Link className="flex items-center gap-1 text-sky-300 text-sm" to="/app"><ChevronLeft size={16}/>OnlyFast</Link>
 <button type="button" aria-label="Refresh analytics" onClick={()=>setRefresh(x=>x+1)} className="p-2"><RefreshCw size={18}/></button></div>
 {!valid?<p role="alert">Choose up to 366 days ending today or earlier.</p>:result?.key!==key?<p role="status">Loading…</p>:!d?<p role="alert">Report unavailable. Sign in with the owner account and retry.</p>:<>
 <h1 className="text-2xl font-bold flex gap-2 items-center"><Activity className="text-sky-400"/>Owner Analytics</h1>
 <nav className="flex flex-wrap gap-1">{tabs.map((name,i)=><button key={name} aria-pressed={tab===i} className={buttons+(tab===i?' bg-sky-400 text-slate-950':' bg-slate-800')} onClick={()=>setTab(i)}>{name}</button>)}</nav>
 </>}
 {(d || !valid || !period) && <div className="flex flex-wrap gap-2 text-sm items-center">
 <select aria-label="Report period" value={period} onChange={e=>setPeriod(Number(e.target.value))} className="bg-slate-800 rounded-lg p-2">
 {[1,7,30,90,0].map(n=><option key={n} value={n}>{n===1?'Today':n?n+' days':'Custom'}</option>)}</select>
 {period===0?<><input aria-label="From" className="bg-slate-800 p-2 rounded" type="date" max={today} value={from} onChange={e=>setFrom(e.target.value)}/><input aria-label="Through" className="bg-slate-800 p-2 rounded" type="date" max={today} value={to} onChange={e=>setTo(e.target.value)}/></>:<span>{start} – {end}</span>} PT</div>}
 {valid && d && <>
 {(tab===0||tab===3)&&<><h2 className="text-slate-300 text-sm">Current snapshot · All dates</h2>
 <Cards items={{'Verified accounts':d.accounts,'Active trials':d.trials,'Paid subscriptions':d.paid,'Known USD MRR':d.monthly==null?'—':'$'+d.monthly.toFixed(2)}}/>
 <p className="text-xs text-slate-400">Gross monthly equivalent from verified billing records. {d.unknown} paid subscriptions without usable USD prices excluded. {d.nonrenewing} trials or subscriptions have renewal off.</p></>}
 <h2 className="text-slate-300 text-sm">Selected period</h2>
 {tab===0 && <Cards items={{'Home requests':m.Request||0,'Opt-in store clicks':(m.Apple||0)+(m['Google Play']||0),'New accounts':d.newAccounts,'Racers with activity':d.users}}/>}
 {tab===1 && <><Cards items={{'Home requests':m.Request||0,'Opt-in visits':m.Visit||0,'Apple clicks':m.Apple||0,'Google Play clicks':m['Google Play']||0}}/>
 <Rows title="Opt-in visits by source" values={d.sources}/><Rows title="Homepage actions" values={{'Play video':m.Video||0,'Pricing link':m.Pricing||0,'Login link':m.Login||0}}/></>}
 {tab<=1 && <><Trend data={d.series} start={start} end={end}/><p className="text-xs text-slate-400">Home requests count HTML requests before sign-in redirects. Reloads and some bots can count. Visits and clicks require permission. Visits group views in one tab by source and campaign with a 30-minute timeout. Clicks do not confirm installs. {d.since?'First counter hour (PT) '+new Date(d.since).toLocaleString('en-US',{timeZone:'America/Los_Angeles'}):'No home requests recorded yet.'}</p></>}
 {(tab===0||tab===2)&&<><Rows title="Racers by feature" values={d.features}/><p className="text-xs text-slate-400">Distinct accounts with saved sessions or latest record updates in range. Excludes marked test accounts and passive viewing. Edits can change past counts.</p></>}
 {tab===2 && <><Cards items={{'New accounts':d.newAccounts,'Racers with activity':d.users}}/><Rows title="Setup classes · 3+ racers" values={d.classes}/></>}
 {tab===3 && <><Cards items={{'Trial starts':d.starts,'Converted in period':d.converted,'Conversion':d.starts?Math.round(100*d.converted/d.starts)+'%':'—','Billing issues':d.events?.BILLING_ISSUE||0}}/>
 <p className="text-xs text-slate-400">Conversions count trial starts with a paid record in the same window. Recent trials may still convert. Cancellations include billing failures.</p>
 <Rows title="Paid plans now" values={d.plans}/><Rows title="Paid by store now" values={d.stores}/><Rows title="RevenueCat events" values={d.events}/></>}
 {tab===6 && <CheckoutDiagnostics key={key} start={start} end={end}/>}
 {tab===5 && d.funnel && <>
 <h2 className="font-bold">Accounts created in range · progress through now</h2>
 <Cards items={Object.fromEntries(['Registered','Reached plan step','Completed onboarding','Rookie eligible'].map(k=>[k,d.funnel[k]]))}/>
 <Rows title="Last saved onboarding step" values={d.progress}/>
 <Cards items={Object.fromEntries(['RevenueCat match or event','Native SDK identified','Trial recorded','Paid now'].map(k=>[k,d.funnel[k]]))}/>
 <p className="text-xs text-slate-400">RevenueCat matches use the Dec 29 customer snapshot plus live billing events. SDK identification is reported separately by updated apps. Counts overlap. Trials include past trials, and paid plans may start without one.</p>
 <Rows title="Plan actions · opt-in accounts" values={Object.fromEntries(['Plan screen shown','Tapped purchase','Continued with access'].map(k=>[k,d.funnel[k]]))}/>
 <p className="text-xs text-slate-400">Only actions recorded after tracking started. A tap does not confirm the store opened or that the customer declined.</p>
 </>}
 {tab===4 && <><Cards items={{'Campaign budget':'$7,500','Tagged visits':t.Visit||0,'Store clicks':(t.Apple||0)+(t['Google Play']||0),'Video clicks':t.Video||0}}/>
 <section className={panel}><h2 className="font-bold">Tulsa Shootout 2027</h2><p className="text-sm my-3">Use this link for event QR codes and promotions. Direct visits and store purchases cannot reliably be attributed to a broadcast.</p><code className="break-all text-sky-300">https://onlyfast.app/?utm_source=tulsa&amp;utm_campaign=tulsa2027</code></section></>}
 </>}
 </div></main>;
}
