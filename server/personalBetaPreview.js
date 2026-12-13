export const personalBetaPreview = 'https://onlyfast-geylve9sy-apex88vents-projects.vercel.app';
export const personalBetaEntry = /<script type="module" crossorigin src="(\/assets\/[\w-]+\.js)"><\/script>/;

export function fetchPersonalBetaPreview(fetcher, oidc, path = '/') {
  return fetcher(`${personalBetaPreview}${path}`, {
    headers: { 'x-vercel-trusted-oidc-idp-token': oidc },
    redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
}
