import { createRoot } from 'react-dom/client';
import './index.css';
import { startAnalytics } from './lib/analytics';

const marketingReview = import.meta.env.MODE === 'marketing-2027-review' ||
  (import.meta.env.ONLYFAST_2027_AGENCY_BETA && /^\/marketing\/?$/.test(window.location.pathname));
if (!marketingReview) startAnalytics();

const rootEl = document.getElementById('root');
if (!rootEl) {
  console.error('[main] Root element #root not found in index.html');
} else {
  if (marketingReview) {
    void import('./pages/Marketing2027Review').then(({ default: Entry }) => createRoot(rootEl).render(<Entry />));
  } else if (import.meta.env.ONLYFAST_2027_PREVIEW && import.meta.env.ONLYFAST_2027_APP) {
    void import('./testingEntry').then(({ mountTestingApp }) => mountTestingApp(rootEl));
  } else {
    const entry = import.meta.env.ONLYFAST_2027_PREVIEW
      ? import('./pages/Phase2027Preview') : import('./App');
    void entry.then(({ default: Entry }) => createRoot(rootEl).render(<Entry />));
  }
}
