import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/outfit';
import '@fontsource-variable/inter';
import './styles/theme.css';
import './styles/app.css';
import { App } from './app/App';
import { installTestHook } from './app/testHook';

if (import.meta.env.VITE_TEST_MODE === 'true') installTestHook();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
