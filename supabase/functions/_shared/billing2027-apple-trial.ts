import 'npm:reflect-metadata@0.2.2';
import { BasicConstraintsExtension, X509Certificate } from 'npm:@peculiar/x509@3.1.0';
import { compactVerify, decodeProtectedHeader, importPKCS8, importX509, SignJWT } from 'npm:jose@6.3.1';
import type { JWSTransactionDecodedPayload, JWSRenewalInfoDecodedPayload, StatusResponse } from 'npm:@apple/app-store-server-library@3.1.0';
import { Buffer } from 'node:buffer';
import { matchesTulsaOffer, type AppleOfferPurchase } from './billing2027-apple-offer.ts';

const bundle = 'app.onlyfast';
const appleAppId = 6792149373;
const legacyProduct = 'app.onlyfast.pro.monthly';
// Apple Root CA – G3, from https://www.apple.com/certificateauthority/.
const root = Buffer.from('MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtfTjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA==', 'base64');
const cutoff = Date.parse('2027-01-01T08:00:00Z');
const appleRoot = new X509Certificate(root);

type Enrollment = {
  transaction_id: string | null;
  lineage_id: string | null;
  started_at: string;
  trial_ends_at: string | null;
};
type Env = (name: string) => string | undefined;

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

// Hosted Supabase lacks the Node X509 operations used by Apple's Node
// verifier. Verify the Apple signing chain and JWS with Web Crypto.
// This is only used for replies fetched directly over Apple's HTTPS API.
export async function verifyAppleServerJws<T>(jws: string): Promise<T> {
  const header = decodeProtectedHeader(jws);
  if (header.alg !== 'ES256' || header.x5c?.length !== 3) throw new Error('APPLE_SIGNING_HEADER_INVALID');
  const [leaf, issuer] = header.x5c.slice(0, 2).map(cert => new X509Certificate(cert));
  const date = new Date();
  if (leaf.issuer !== issuer.subject || issuer.issuer !== appleRoot.subject ||
      appleRoot.notBefore > date || appleRoot.notAfter < date ||
      !issuer.getExtension(BasicConstraintsExtension)?.ca ||
      !leaf.getExtension('1.2.840.113635.100.6.11.1') ||
      !issuer.getExtension('1.2.840.113635.100.6.2.1')) throw new Error('APPLE_SIGNING_CHAIN_INVALID');

  const signatures = await Promise.all([
    issuer.verify({ publicKey: appleRoot.publicKey, date }),
    leaf.verify({ publicKey: issuer.publicKey, date }),
  ]);
  if (signatures.some(valid => !valid)) throw new Error('APPLE_SIGNING_CHAIN_INVALID');
  const key = await importX509(leaf.toString('pem'), 'ES256');
  const { payload } = await compactVerify(jws, key, { algorithms: ['ES256'] });
  return JSON.parse(new TextDecoder().decode(payload)) as T;
}

export async function appleServerApiToken(env: Env) {
  const keyId = env('BILLING2027_APPLE_SERVER_KEY_ID');
  const issuerId = env('BILLING2027_APPLE_SERVER_ISSUER_ID');
  const signingKey = env('BILLING2027_APPLE_SERVER_PRIVATE_KEY_B64');
  if (!keyId || !issuerId || !signingKey) throw new Error('APPLE_VERIFIER_UNAVAILABLE');
  const key = await importPKCS8(Buffer.from(signingKey, 'base64').toString('utf8'), 'ES256');
  return new SignJWT({ bid: bundle }).setProtectedHeader({ alg: 'ES256', kid: keyId, typ: 'JWT' })
    .setIssuer(issuerId).setAudience('appstoreconnect-v1').setIssuedAt().setExpirationTime('5m').sign(key);
}

async function appleStoreGet(env: Env, environment: AppleOfferPurchase['environment'], path: string, fetcher: typeof fetch) {
  const token = await appleServerApiToken(env);
  const host = environment === 'sandbox' ? 'api.storekit-sandbox.apple.com' : 'api.storekit.apple.com';
  return fetcher(`https://${host}/inApps/v1/${path}`, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    redirect: 'error', signal: AbortSignal.timeout(8_000),
  });
}

export async function verifyAppleOffer(env: Env, purchase: AppleOfferPurchase, fetcher: typeof fetch = fetch) {
  if (!/^\d+$/.test(purchase.transactionId)) return false;
  const response = await appleStoreGet(env, purchase.environment, 'transactions/' + purchase.transactionId, fetcher);
  if (!response.ok) throw new Error('APPLE_OFFER_LOOKUP_FAILED');
  const { signedTransactionInfo } = await response.json();
  if (typeof signedTransactionInfo !== 'string' || !signedTransactionInfo) throw new Error('APPLE_SIGNATURE_REQUIRED');
  const transaction = await verifyAppleServerJws<JWSTransactionDecodedPayload>(signedTransactionInfo);
  return matchesTulsaOffer(transaction, purchase);
}

export async function verifyAppleTrialTerms(env: Env, trial: Enrollment, revenueCatEvent: object,
  fetcher: typeof fetch = fetch) {
  const lineage = trial.lineage_id;
  const enrolled = Date.parse(trial.started_at);
  const ends = Date.parse(trial.trial_ends_at ?? '');
  if (!lineage || !/^\d+$/.test(lineage) || lineage !== trial.transaction_id ||
      !Number.isFinite(enrolled) || enrolled >= cutoff || !Number.isFinite(ends) || ends <= enrolled) return null;

  const response = await appleStoreGet(env, 'production', 'subscriptions/' + lineage, fetcher);
  if (!response.ok) throw new Error('APPLE_SUBSCRIPTION_LOOKUP_FAILED');
  const status = await response.json() as StatusResponse;
  const matches = status.data?.flatMap(group => group.lastTransactions ?? [])
    .filter(transaction => transaction.originalTransactionId === lineage) ?? [];
  if (status.environment !== 'Production' || status.bundleId !== bundle ||
      status.appAppleId !== appleAppId || matches.length !== 1) throw new Error('APPLE_SUBSCRIPTION_NOT_VERIFIED');

  const { signedRenewalInfo, signedTransactionInfo, status: currentStatus } = matches[0];
  if (!signedTransactionInfo || !signedRenewalInfo) throw new Error('APPLE_SIGNATURE_REQUIRED');
  const [transaction, renewal] = await Promise.all([
    verifyAppleServerJws<JWSTransactionDecodedPayload>(signedTransactionInfo),
    verifyAppleServerJws<JWSRenewalInfoDecodedPayload>(signedRenewalInfo),
  ]);
  if (transaction.originalTransactionId !== lineage || renewal.originalTransactionId !== lineage ||
      transaction.bundleId !== bundle || transaction.environment !== 'Production' || renewal.environment !== 'Production' ||
      transaction.productId !== legacyProduct || renewal.productId !== legacyProduct ||
      transaction.inAppOwnershipType !== 'PURCHASED') throw new Error('APPLE_SUBSCRIPTION_NOT_VERIFIED');
  // The trial has already changed by the time of a delayed replay.
  if (transaction.transactionId !== lineage || currentStatus !== 1 || transaction.revocationDate) return null;
  if (transaction.originalPurchaseDate !== enrolled || transaction.purchaseDate !== enrolled ||
      transaction.expiresDate !== ends || transaction.offerType !== 1 ||
      (transaction.offerDiscountType !== 'FREE_TRIAL' && transaction.price !== 0) ||
      (transaction.price != null && transaction.price !== 0)) throw new Error('APPLE_TRIAL_NOT_VERIFIED');

  if (renewal.autoRenewStatus !== 1 || renewal.autoRenewProductId !== legacyProduct ||
      renewal.priceIncreaseStatus != null || renewal.renewalPrice == null ||
      !Number.isSafeInteger(renewal.renewalPrice) || renewal.renewalPrice <= 0 ||
      renewal.renewalPrice % 10 !== 0 || !renewal.currency || !/^[A-Z]{3}$/.test(renewal.currency)) return null;

  return {
    lineage_id: lineage,
    trial_transaction: lineage,
    enrolled_at: trial.started_at,
    trial_end: trial.trial_ends_at,
    monthly_cents: renewal.renewalPrice / 10,
    currency: renewal.currency,
    store_sha256: await sha256(JSON.stringify([signedTransactionInfo, signedRenewalInfo])),
    revenuecat_sha256: await sha256(JSON.stringify(revenueCatEvent)),
  };
}
