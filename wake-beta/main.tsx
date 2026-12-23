import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createClient} from '@supabase/supabase-js';
import Recorder from '../src/features/track-trace/TrackTraceRecorder';
import {removeDraft} from '../src/features/track-trace/recordingJournal';
import {modes,run} from './fixtures';
import '../src/index.css';

const owner = '05d41970-fc36-406a-a5ca-8ff92fd3ed8f';
const style = 'w-full rounded-lg border border-slate-300 p-3';
const button = style+' bg-blue-700 text-white font-semibold';
function Test() {
  const [verified,verify] = useState(false);
  const [session,start] = useState('');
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
  const screen = (window as any).median?.screen ?? (window as any).gonative?.screen;
  return <main className="mx-auto max-w-xl space-y-4 p-4">
    <header className="rounded-xl bg-slate-900 p-5 text-white">
      <p className="text-sm font-semibold text-sky-300">ONLYFAST · PRIVATE BETA</p>
      <h1 className="my-2 text-2xl font-bold">Track Trace screen test</h1>
      <p>Simulated GPS and setup. Real screen controls. Test results stay on this device.</p>
    </header>
    {message && <p role="status" className="rounded-lg bg-slate-100 p-3 text-slate-900">{message}</p>}
    {!verified ? <form className="space-y-3" onSubmit={login}>
      <p>Sign in with your existing OnlyFast beta account.</p>
      <input required name="email" type="email" autoComplete="username" aria-label="Email" placeholder="Email" className={style}/>
      <input required name="password" type="password" autoComplete="current-password" aria-label="Password" placeholder="Password" className={style}/>
      <button disabled={pending} className={button}>{pending?'Checking…':'Sign in'}</button>
    </form> : <>
      <p>Median controls {screen?.keepScreenOn && screen?.keepScreenNormal?'detected':'unavailable'} · Browser API {navigator.wakeLock?'detected':'unavailable'}</p>
      {!session ? <>
        <p>Choose a mode, then arm the recorder. Timed modes cross the line at 90 seconds and every two minutes after that. Leave the device untouched for 10 minutes.</p>
        {modes.map((label,i)=><button className={button} key={label} onClick={()=>{run.mode=i;report('');start(crypto.randomUUID())}}>{label}</button>)}
      </> : <>
        <button className={style} onClick={()=>{start('');report('Cancelled');void removeDraft(owner,session)}}>Cancel test</button>
        <Recorder key={session} sessionId={session} userId={owner} onSaved={()=>{start('');report(run.summary)}}/>
      </>}
    </>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<Test/>);
