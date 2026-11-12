import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './App';
import {ErrorBoundary} from './ErrorBoundary';
import './styles.css';
import {applyTheme} from './theme';
applyTheme();
createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><App/></ErrorBoundary></React.StrictMode>);
