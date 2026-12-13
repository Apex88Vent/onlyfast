const storageKey = 'onlyfast-2027-mfzajhnfonrfuiwxgvhe-auth';
const production = 'https://onlyfast.app/app?nativeApp=true';
const api = '/api/personal-beta';

export const betaExitScript = `try { localStorage.removeItem(${JSON.stringify(storageKey)}); } catch {}\nlocation.replace(${JSON.stringify(production)});`;

export const betaBootScript = `
const entry = document.currentScript.dataset.entry;
const bar = document.createElement('form');
bar.method = 'POST';
bar.action = '${api}?action=exit';
bar.setAttribute('aria-label', 'Private beta');
bar.style.cssText = 'display:flex;justify-content:center;gap:12px;align-items:center;flex-wrap:wrap;padding:8px;background:#fff1c8;color:#262014;font:600 14px system-ui';
const exit = document.createElement('button');
exit.type = 'submit';
exit.setAttribute('role', 'switch');
exit.setAttribute('aria-checked', 'true');
exit.textContent = 'Beta Features · Exit beta';
exit.style.cssText = 'border:1px solid currentColor;border-radius:6px;padding:6px 10px';
bar.append(exit);
document.body.prepend(bar);

if (/Android/i.test(navigator.userAgent) && /Median|GoNative/i.test(navigator.userAgent)) {
  const enable = document.createElement('button');
  enable.type = 'button';
  enable.textContent = 'Enable GPS';
  enable.style.cssText = 'border:1px solid currentColor;border-radius:6px;padding:6px 10px';
  const locationStatus = document.createElement('span');
  locationStatus.setAttribute('role', 'status');
  enable.addEventListener('click', () => {
    const locationBridge = window.median?.android?.geoLocation;
    if (typeof locationBridge?.promptLocationServices !== 'function') {
      locationStatus.textContent = 'Location controls are unavailable. Try reopening OnlyFast.';
      return;
    }
    locationBridge.promptLocationServices();
    locationStatus.textContent = 'Allow precise location, then start GPS in Track Trace.';
  });
  bar.append(enable);
  bar.append(locationStatus);
}

async function bootBeta() {
  try {
    const response = await fetch('${api}?action=session', { method: 'POST', cache: 'no-store', redirect: 'error' });
    if (!response.ok) throw new Error('Beta access unavailable');
    const { session } = await response.json();
    const key = ${JSON.stringify(storageKey)};
    // Supabase may have rotated the testing refresh token since entry.
    let current;
    try { current = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
    if (current?.user?.id !== session.user.id || (Number(current.expires_at) || 0) <= Number(session.expires_at)) {
      localStorage.setItem(key, JSON.stringify(session));
    }
    if (!/^\\/assets\\/[\\w-]+\\.js$/.test(entry)) throw new Error('Beta entry unavailable');
    await import(entry);
  } catch {
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = 'Beta access is unavailable. Exit beta to return to OnlyFast.';
    document.getElementById('root').replaceChildren(message);
  }
}
window.addEventListener('pageshow', async event => {
  if (!event.persisted) return;
  try {
    const response = await fetch('${api}?action=active', { method: 'POST', cache: 'no-store', redirect: 'error' });
    if (response.ok) return;
  } catch {}
  location.replace(${JSON.stringify(production)});
});
void bootBeta();
`;
