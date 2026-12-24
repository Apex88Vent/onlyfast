import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createClient} from '@supabase/supabase-js';
import Recorder from '../src/features/track-trace/TrackTraceRecorder';
import {requestSessionStart, type SessionStart} from '../src/features/track-trace/sessionStart';
import {removeDraft} from '../src/features/track-trace/recordingJournal';
import {modes,run} from './fixtures';
import '../src/index.css';

const owner = '05d41970-fc36-406a-a5ca-8ff92fd3ed8f';
const style = 'w-full rounded-lg border border-slate-300 p-3';
const button = style+' bg-blue-700 text-white font-semibold';
function Test() {
  const [verified,verify] = useState(false);
  const [session,start] = useState<{id:string; sensors:SessionStart} | null>(null);
  const [mode,choose] = useState(0);
  const [linked,linkSetup] = useState(false);
  const [message,report] = useState('');
  const [pending,busy] = useState(false);
  async function login(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    event.currentTarget.reset();
    busy(true);
    try {
      const client = createClient('https://thpyjvwtfvfxiufchrxn.supabase.co',
        'sb_publishable_ybLt4_i5kyRQxjRv4YbRsg_kcEqzTxv',
        {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
      const {data} = await client.auth.signInWithPassword({email:String(form.get('email')).trim(),password:String(form.get('password'))});
      if (data.user?.id !== owner) throw Error();
      const check = await client.from('beta_tester_accounts').select('beta_features_enabled').eq('user_id',owner).single();
      if (!check.data?.beta_features_enabled) throw Error();
      verify(true);report('');
    } catch {report('Could not verify the authorized OnlyFast beta account.');}
    finally {busy(false);}
  }
  return <main className="mx-auto max-w-xl space-y-4 p-4">
    <header className="rounded-xl p-5 text-white" style={{background:"#09131f"}}>
      <p className="text-sm font-semibold text-sky-300">ONLYFAST · PRIVATE BETA</p>
      <h1 className="my-2 text-2xl font-bold">Track Trace</h1>
      <p>Test GPS and setup · Live phone motion · Local results</p>
    </header>
    {message && <p role="status" className="rounded-lg bg-slate-100 p-3 text-slate-900">{message}</p>}
    {!verified ? <form className="space-y-3" onSubmit={login}>
      <p>Sign in with your existing OnlyFast beta account.</p>
      <input required name="email" type="email" autoComplete="username" aria-label="Email" placeholder="Email" className={style}/>
      <input required name="password" type="password" autoComplete="current-password" aria-label="Password" placeholder="Password" className={style}/>
      <button disabled={pending} className={button}>{pending?'Checking…':'Sign in'}</button>
    </form> : <>
      {!session ? <>
        <label className="block font-semibold" htmlFor="mode">Recording mode</label>
        <select id="mode" className={style} value={mode} onChange={e=>{choose(Number(e.target.value));linkSetup(e.target.value==="2")}}>
          {modes.map((label,i)=><option key={label} value={i}>{label}</option>)}
        </select>
        <label className="flex items-center gap-3 rounded-xl border p-4">
          <input type="checkbox" checked={linked} onChange={e=>linkSetup(e.target.checked)} className="h-5 w-5"/>
          <span>Link to Existing Setup<br/><small>Test setup · Practice</small></span>
        </label>
        {mode!==0 && <p>The test oval crosses the line at 90 seconds and every two minutes after that.</p>}
        <button type="button" className={button} style={{background:'#007DAE'}} onClick={()=>{
          run.mode=mode;run.linked=linked;
          report('');
          start({id:crypto.randomUUID(),sensors:requestSessionStart()});
        }}>Start Session</button>
      </> : <>
        <Recorder key={session.id} sessionId={session.id} initialStart={session.sensors}
          userId={owner} onSaved={()=>{start(null);report(run.summary)}}/>
        <button className={style} onClick={()=>{start(null);report('Cancelled');void removeDraft(owner,session.id)}}>Cancel test</button>
      </>}
    </>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<Test/>);
