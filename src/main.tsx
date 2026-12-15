import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

const container = document.getElementById('root');
if (!container) throw new Error('Drift Lens could not find its #root element.');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
