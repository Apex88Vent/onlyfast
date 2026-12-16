import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { startAnalytics } from './lib/analytics';

const root = document.getElementById('root');
if (root) {
  startAnalytics();
  createRoot(root).render(<App />);
} else {
  console.error('[main] Root element #root not found in index.html');
}
