import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/outfit';
import '@fontsource-variable/inter';
import './styles/theme.css';
import './styles/app.css';
import { App } from './app/App';
import { installTestHook } from './app/testHook';

if (import.meta.env.VITE_TEST_MODE === 'true') installTestHook();

// The material gallery exists only in the test build: production drops this branch and its chunk.
if (import.meta.env.VITE_TEST_MODE === 'true' && window.location.hash.startsWith('#/kit')) {
  void import('./engine/kit/gallery').then((m) => m.mountGallery(document.getElementById('root')!, window.location.hash));
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
