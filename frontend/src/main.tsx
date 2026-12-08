import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from '@/app/App';
import {ErrorBoundary} from '@/app/ErrorBoundary';
import {watchLaunch} from '@/app/launch';
import {FeedbackProvider} from '@/components/feedback';
import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import './styles/kit.css';
import './styles/screens.css';
import './styles/cards.css';
import {applyTheme} from '@/lib/theme';
applyTheme();
watchLaunch();
// Keeps the app's own files so a reopened app draws straight away, even while the server wakes (public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* the app works without it */ }); });
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><FeedbackProvider><App/></FeedbackProvider></ErrorBoundary></React.StrictMode>);
