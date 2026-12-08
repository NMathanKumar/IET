/**
 * React Application Entry Point
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import { initializeAmplify } from './config/amplifyConfig';
import App from './app/App';
import { setupAuthDebugConsole } from './debug/auth-console-debug';
import '@styles/index.css';

// Initialize Amplify once at startup before rendering the app
initializeAmplify();

// Setup authentication debugging helper (available in browser console)
setupAuthDebugConsole();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
