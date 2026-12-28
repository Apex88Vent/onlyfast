// Update the immutable deployment and its reviewed full-app entry together.
export const personalBetaPreview = 'https://onlyfast-qwld5ue52-apex88vents-projects.vercel.app';
export const personalBetaEntry = /<script type="module" crossorigin src="(\/assets\/main-D-FkaxE7\.js)"><\/script>/;
// The testing account bridge still expects this registered request origin.
export const personalBetaBrokerOrigin = 'https://onlyfast-geylve9sy-apex88vents-projects.vercel.app';

export function fetchPersonalBetaPreview(fetcher, oidc, path = '/') {
  return fetcher(`${personalBetaPreview}${path}`, {
    headers: { 'x-vercel-trusted-oidc-idp-token': oidc },
    redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
}
