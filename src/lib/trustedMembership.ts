import type { MembershipState, MembershipTier } from './membership';
import { billing2027TierAt, type Billing2027Status } from './billing2027State.ts';

type Subscription = { plan: string | null; status: string | null; subscription_source?: string | null; revenuecat_expires_at?: string | null };
type Grants = Record<string, unknown>;
const empty: MembershipState = { membership_tier: 'rookie', promo_code_used: null, promo_access_level: null,
  promo_access_started_at: null, promo_access_expires_at: null, has_admin_full_access: false };

// Inputs must come from an authenticated database read and auth.getUser().app_metadata.
// Neither browser storage nor user_metadata participates in permission decisions.
export function resolveAuthorizedMembership(row: Subscription | null, grants: Grants = {}, now = Date.now(), testTier: MembershipTier | null = null): MembershipState {
  if (testTier) return { ...empty, membership_tier: testTier };
  if (grants.has_admin_full_access === true) return { ...empty, membership_tier: 'team', has_admin_full_access: true };
  const nativeActive = row?.subscription_source !== 'revenuecat' ||
    (typeof row.revenuecat_expires_at === 'string' && Date.parse(row.revenuecat_expires_at) > now);
  const paid = nativeActive && ['active', 'trialing'].includes(row?.status?.toLowerCase() || '');
  const paidTier = paid && ['teams', 'team'].includes(row?.plan?.toLowerCase() || '') ? 'team' : paid && row?.plan?.toLowerCase() === 'pro' ? 'pro' : 'rookie';
  const expiration = typeof grants.promo_access_expires_at === 'string' && grants.promo_access_expires_at ? grants.promo_access_expires_at : null;
  const level = !expiration || Date.parse(expiration) > now ? String(grants.promo_access_level || '').toLowerCase() : '';
  const grantTier = ['team', 'teams', 'admin', 'admin_full_access'].includes(level) ? 'team' : level === 'pro' ? 'pro' : 'rookie';
  const grantWins = grantTier === 'team' && paidTier !== 'team' || grantTier === 'pro' && paidTier === 'rookie';
  return grantWins ? { ...empty, membership_tier: grantTier, promo_access_level: level, promo_access_expires_at: expiration } :
    { ...empty, membership_tier: paidTier };
}

let activeUser: string | null = null;
let authorization: { row: Subscription | null; grants: Grants; testTier: MembershipTier | null; serverTier: MembershipTier | null;
  billing: Billing2027Status | null; serverOffset: number } | null = null;
// Advertising may fail closed without changing subscription entitlement behavior.
export const AD_AUTHORIZATION_MAX_AGE_MS = 5 * 60 * 1000;
let advertisingVerifiedAt: number | null = null;
let revision = 0;
export function getMembershipRevision() { return revision; }
// Publish a time-based change even when a renewal lookup is offline. Every
// reader recomputes expiration from the original server-authorized records.
export function notifyMembershipExpiration() { changed(); }
function changed() {
  revision++;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('membership-updated'));
}
export function clearTrustedMembership(userId: string | null = null) {
  if (activeUser === userId && userId !== null) return;
  activeUser = userId;
  authorization = null;
  advertisingVerifiedAt = null;
  changed();
}
export function setTrustedAuthorization(userId: string, row: Subscription | null, grants: Grants, testTier: MembershipTier | null = null, serverTier: MembershipTier | null = null, billing: Billing2027Status | null = null) {
  activeUser = userId;
  authorization = { row: row ? { ...row } : null, grants: { ...grants }, testTier, serverTier,
    billing: billing?.user_id === userId ? { ...billing } : null, serverOffset: billing ? Date.parse(billing.server_now)-Date.now() : 0 };
  advertisingVerifiedAt = Date.now();
  changed();
}
export function getTrustedMembership(userId: string | null = activeUser): MembershipState | null {
  if (userId !== activeUser) return null;
  if (authorization?.billing && !authorization.testTier) {
    const tier=billing2027TierAt(authorization.billing,Date.now()+authorization.serverOffset);
    return { ...empty,membership_tier:tier==='admin'?'team':tier,has_admin_full_access:tier==='admin' };
  }
  return authorization ? resolveAuthorizedMembership(authorization.row, authorization.grants, Date.now(), authorization.serverTier ?? authorization.testTier) : null;
}

// Set only from the authenticated, own-account test-tier RPC, never beta caches.
export function getTrustedTestTier(userId: string | null = activeUser): MembershipTier | null {
  return userId === activeUser ? authorization?.testTier ?? null : null;
}

/** Invalidate only advertising evidence while a membership refresh is pending. */
export function invalidateAdvertisingMembership(userId: string | null) {
  if (activeUser !== userId || advertisingVerifiedAt === null) return;
  advertisingVerifiedAt = null;
  changed();
}

export function getAdvertisingAuthorizationExpiry(): number | null {
  return advertisingVerifiedAt === null ? null : advertisingVerifiedAt + AD_AUTHORIZATION_MAX_AGE_MS;
}

/** Never substitute the default Rookie tier for missing, stale or another user's evidence. */
export function getTrustedAdvertisingMembership(userId: string, now = Date.now(), applyTestTier = true): MembershipState | null {
  if (!userId || activeUser !== userId || !authorization || advertisingVerifiedAt === null ||
      now < advertisingVerifiedAt || now >= advertisingVerifiedAt + AD_AUTHORIZATION_MAX_AGE_MS) return null;
  const { billing, serverTier, serverOffset } = authorization;
  if (billing) {
    const serverNow = now + serverOffset;
    // A paid receipt remains ad-free even if an experimental tier masks access.
    const hasCurrentSubscription = billing.provider && ['active', 'trialing', 'grace'].includes(billing.status || '') &&
      billing.expires_at && Date.parse(billing.expires_at) > serverNow;
    if (billing2027TierAt(billing, serverNow) !== 'rookie' || hasCurrentSubscription) return null;
  } else if (serverTier && serverTier !== 'rookie') {
    return null;
  }
  // Preserve every server-authorized promotional exemption, including ambassador
  // grants that do not confer a subscription tier. Never consult user_metadata.
  if ((!applyTestTier || !authorization.testTier) && authorization.grants.promo_access_level) return null;
  if (authorization.row && !['free', 'rookie', 'pro', 'team', 'teams'].includes(
    authorization.row.plan?.toLowerCase() || '')) return null;
  return resolveAuthorizedMembership(authorization.row, authorization.grants, now, applyTestTier ? authorization.testTier : null);
}

export function getMembershipExpiration(): number | null {
  if (!authorization || authorization.testTier) return null;
  const values = [authorization.row?.subscription_source === 'revenuecat' ? authorization.row.revenuecat_expires_at : null,
    authorization.grants.promo_access_expires_at, authorization.billing?.valid_until
      ? new Date(Date.parse(authorization.billing.valid_until)-authorization.serverOffset).toISOString() : null];
  const future = values.filter((value): value is string => typeof value === 'string')
    .map(Date.parse).filter(value => Number.isFinite(value) && value > Date.now());
  return future.length ? Math.min(...future) : null;
}
