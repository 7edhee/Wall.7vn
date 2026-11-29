import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import InfoPage from './InfoPage';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <InfoPage />
  </StrictMode>
);
