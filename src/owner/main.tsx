import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '../styles.css';
import './owner.css';
import { OwnerDashboard } from './OwnerDashboard';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OwnerDashboard />
  </StrictMode>,
);
