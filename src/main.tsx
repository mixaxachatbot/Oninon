import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './styles.css';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OledOverlay } from './components/OledOverlay';
import { isLiveWindow, isOledWindow } from './lib/bridge';
import { applyFakeOledToDocument } from './lib/fakeOled';
import { ToastProvider } from './state/ToastContext';
import { LibraryProvider } from './state/LibraryContext';
import { AccountProvider } from './state/AccountContext';
import { installErrorCapture } from './lib/errorLog';
import { applyCachedTheme } from './lib/theme';

applyCachedTheme();
applyFakeOledToDocument();

// Make the hosted web version installable as an app and usable offline. Desktop apps
// (Electron and Rust) load their files locally, so they do not register a service worker.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !window.oninon) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
      console.warn('Service worker registration failed', error);
    });
  });
}

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element.');

// The live desktop runs in its own window. Load it only when that window opens.
const LiveWallpaper = lazy(() =>
  import('./components/LiveWallpaper').then((module) => ({ default: module.LiveWallpaper })),
);

const root = createRoot(container);

if (isOledWindow()) {
  // Fake OLED overlay window: a tiny click-through dim and vignette layer, no app UI.
  root.render(
    <StrictMode>
      <OledOverlay />
    </StrictMode>,
  );
} else if (isLiveWindow()) {
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <Suspense fallback={null}>
          <LiveWallpaper />
        </Suspense>
      </ErrorBoundary>
    </StrictMode>,
  );
} else {
  // Save runtime errors so the Errors tab can show them and the helper can read them.
  installErrorCapture(() => window.location.hash.replace(/^#\/?/, '') || 'explore');
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <ToastProvider>
          <AccountProvider>
            <LibraryProvider>
              <App />
            </LibraryProvider>
          </AccountProvider>
        </ToastProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
}
