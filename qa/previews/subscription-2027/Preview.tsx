import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes, useNavigate } from 'react-router-dom';
import Upgrade from '@/pages/Upgrade';
import OnboardingFlow from '@/components/OnboardingFlow';
import SettingsModal from '@/components/SettingsModal';
import * as fixture from './fixtures';
function Onboarding() {
  const navigate = useNavigate();
  return <OnboardingFlow key={fixture.currentId} userId={fixture.currentId} onProgress={async (step, discipline, car) => { fixture.calls.push({ name: 'onboarding-progress', step, discipline, car }); }} onComplete={async car => { fixture.calls.push({ name: 'onboarding-complete', car }); navigate('/app'); }} />;
}
function Account() { const navigate = useNavigate(); return <SettingsModal key={fixture.currentId} isOpen user={fixture.user()} onClose={() => navigate('/app')} />; }
function Preview() {
  fixture.useFixture();
  return <><aside className="space-y-2 border-b bg-white p-3 text-sm">
    <p className="font-bold text-[#007DAE]">LOCAL SYNTHETIC REVIEW · OnlyFast 2027 Phase 4A</p>
    <p>No real account, hosted database, purchase or provider action. Server states below are labelled fixtures.</p>
    <div className="flex flex-wrap items-center gap-3">
      <label>Synthetic account state <select aria-label="Synthetic account state" className="ml-1 max-w-full rounded border p-2" value={fixture.stateName} onChange={event => fixture.setState(event.target.value)}>
        {['sportsman', 'pro', 'factory', 'legacypro', 'legacyteams', 'rookieeligible', 'rookieineligible', 'expired', 'trial', 'grandfathered', 'classrequired', 'unavailable', 'signedout'].map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={fixture.isNativeApp} onChange={event => fixture.setNative(event.target.checked)} />Simulate native context</label>
      <button className="min-h-11 rounded border px-3" onClick={fixture.switchUser}>Switch synthetic account</button>
    </div>
    <nav className="flex flex-wrap gap-4 text-[#007DAE] underline"><Link to="/upgrade">Upgrade</Link><Link to="/pricing">Pricing</Link><Link to="/checkout">Checkout</Link><Link to="/onboarding">Onboarding</Link><Link to="/account">Account Settings</Link><Link to="/app">Landing</Link></nav>
  </aside><Routes>
    {['/', '/upgrade', '/pricing', '/checkout'].map(route => <Route key={route} path={route} element={<Upgrade />} />)}
    <Route path="/onboarding" element={<Onboarding />} /><Route path="/account" element={<Account />} />
    <Route path="/app" element={<main className="mx-auto max-w-3xl p-6"><img src="/onlyfast-logo.png" alt="OnlyFast" className="mb-5 w-60 max-w-full" /><h1 className="text-2xl font-bold">Landing page · local navigation fixture</h1><p className="mt-3">The existing onboarding and upgrade callbacks reached the landing route. This review does not create paid access or reproduce the dashboard.</p></main>} />
  </Routes></>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><Preview /></BrowserRouter>);
