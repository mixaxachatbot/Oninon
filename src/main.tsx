import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './styles.css';
import { App } from './App';
import { LiveWallpaper } from './components/LiveWallpaper';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isLiveWindow } from './lib/bridge';
import { ToastProvider } from './state/ToastContext';
import { LibraryProvider } from './state/LibraryContext';

// Make the hosted web version installable as an app and usable offline.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
      console.warn('Service worker registration failed', error);
    });
  });
}

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element.');

const root = createRoot(container);

if (isLiveWindow()) {
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <LiveWallpaper />
      </ErrorBoundary>
    </StrictMode>,
  );
} else {
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <ToastProvider>
          <LibraryProvider>
            <App />
          </LibraryProvider>
        </ToastProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
}
