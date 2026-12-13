import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { ClerkProvider } from '@clerk/react';
import '@fontsource/press-start-2p/400.css';
import { ClerkBridge } from './auth/ClerkBridge.js';
import { App } from './App.js';
import './styles.css';

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || import.meta.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const tree = publishableKey ? (
  <ClerkProvider publishableKey={publishableKey} afterSignOutUrl="/">
    <ClerkBridge>
      <App />
    </ClerkBridge>
    <Analytics />
  </ClerkProvider>
) : (
  <>
    <App />
    <Analytics />
  </>
);

createRoot(document.getElementById('root')!).render(<StrictMode>{tree}</StrictMode>);
