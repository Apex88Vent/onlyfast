import { useEffect, useRef, useState } from 'react';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { hideExternalPayments, isNativeApp } from '@/lib/paymentVisibility';
import type { Native2027PackageId } from '@/lib/subscription2027Catalog';

type Options = { enabled:boolean; eligible:boolean; promo:boolean };
export function useBrowserCheckout(user?:string) {
  const browser=!!(user && import.meta.env.ONLYFAST_2027_RELEASE && !isNativeApp && !hideExternalPayments &&
    supabaseUrl==='https://thpyjvwtfvfxiufchrxn.supabase.co' &&
    ['https://onlyfast.app','https://www.onlyfast.app'].includes(window.location.origin));
  const [state,setState]=useState<{user:string; options:Options}>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [code,setCode]=useState('');
  const locked=useRef(false);
  const current=useRef(user);
  current.current=user;
  const options=browser && state?.user===user ? state?.options : undefined;
  async function call(op:string,params:Record<string,unknown>={}){
    if(!browser||!user||current.current!==user)throw Error();
    const r=await supabase.functions.invoke('web-checkout-2027',{body:{op,user,...params}});
    if(r.error||!r.data||current.current!==user)throw Error();
    return r.data;
  }
  useEffect(()=>{
    if(!browser||!user)return;
    let live=true;
    setState(undefined);setMessage('');setCode('');
    const url=new URL(window.location.href);
    const op=url.searchParams.get('web_checkout');
    void (async()=>{
      if(op==='verify'||op==='cancel'){
        setBusy(true);
        const r=await call(op);
        if(!live)return;
        if(['active','trialing'].includes(r.state)){
          window.location.replace('/app');return;
        }
        if(op==='verify'||r.state==='pending'){setMessage('Waiting for Stripe confirmation. Refresh this page before trying again.');return;}
        url.searchParams.delete('web_checkout');
        window.history.replaceState(window.history.state,'',url);
      }
      const next=await call('options');
      if(live)setState({user,options:next});
    })().catch(()=>{if(live)setMessage('Unable to check web billing. Refresh this page to retry.');})
      .finally(()=>{if(live)setBusy(false);});
    return ()=>{live=false;};
  },[browser,user]);
  async function run(op:'start'|'portal'|'cancel',plan?:Native2027PackageId){
    if(locked.current||busy||!browser||!user)return;
    locked.current=true; setBusy(true);setMessage('');
    try {
      const monthly=plan==='$rc_monthly';
      const promo=monthly && options?.promo ? code.trim().toUpperCase() : '';
      const days=promo?30:options?.eligible && (monthly||plan==='$rc_annual')?14:0;
      const r=await call(op,{plan,code:promo,days});
      if(r.legacy && op==='portal'){
        const old=await supabase.functions.invoke('create-billing-portal-session',{body:{}});
        if(old.error||current.current!==user)throw Error();
        r.url=old.data?.url;
      }
      if(r.state==='trialing'||r.state==='active'){window.location.replace('/app');return;}
      if(r.url){
        const dest=new URL(r.url);
        if(dest.origin!==(op==='portal'?'https://billing.stripe.com':'https://checkout.stripe.com'))throw Error();
        window.location.assign(dest.href);return;
      }
      setMessage(r.error==='code'?'This code is invalid or expired. Check it or remove it to continue.':
        r.error==='open'?'Another checkout is open.':r.state==='none'?'Checkout closed. Select your plan to continue.':
        'Refresh to confirm your membership and trial eligibility before continuing.');
    } catch {setMessage('Unable to open Stripe. Refresh your membership before retrying.');}
    finally {locked.current=false;setBusy(false);}
  }
  return {browser,options,busy,code,setCode,run,message};
}
