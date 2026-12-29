import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@capacitor/filesystem';
import '@capacitor/share';
import '@capacitor/browser';
import 'capacitor-secure-storage-plugin';
import './index.css';
import App from './AIBackgroundGenerator';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
