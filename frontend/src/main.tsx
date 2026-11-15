import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from '@/app/App';
import {ErrorBoundary} from '@/app/ErrorBoundary';
import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import {applyTheme} from '@/lib/theme';
applyTheme();
createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><App/></ErrorBoundary></React.StrictMode>);
