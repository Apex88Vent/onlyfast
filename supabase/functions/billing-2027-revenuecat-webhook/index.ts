import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.2';
import { nativeBilling2027Handler } from '../_shared/billing2027-production.ts';
import { verifyAppleOffer, verifyAppleTrialTerms } from '../_shared/billing2027-apple-trial.ts';
Deno.serve(nativeBilling2027Handler('revenuecat-webhook', Deno.env.get, createClient, fetch, verifyAppleTrialTerms,
  purchase => verifyAppleOffer(Deno.env.get, purchase)));
