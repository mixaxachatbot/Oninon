import { LoaderCircle, RotateCw } from 'lucide-react';
import type { UpdateState } from '../types';

interface UpdateNoticeProps {
  state: UpdateState | null;
  onRestart: () => void;
  onRetry: () => void;
}

/**
 * Small sidebar note for background updates. It never covers the app. While Oninon
 * downloads, it shows quiet progress. When the update is ready, it offers Restart.
 * The update also installs by itself when the user quits Oninon.
 */
export function UpdateNotice({ state, onRestart, onRetry }: UpdateNoticeProps) {
  if (!state) return null;
  const { status } = state;
  if (status === 'current' || status === 'checking') return null;

  const version = state.latestVersion ? ` ${state.latestVersion}` : '';
  const percent = Math.round(Math.max(0, Math.min(1, state.progress || 0)) * 100);

  if (status === 'ready') {
    return (
      <section className="update-notice is-ready" aria-label="Update ready">
        <div className="update-notice-head">
          <span className="update-notice-dot" aria-hidden="true" />
          <strong>Update{version} ready</strong>
        </div>
        <p>Restart to install it now. It also installs when you quit.</p>
        <button
          type="button"
          className="btn btn-primary btn-sm update-notice-btn"
          onClick={onRestart}
        >
          <RotateCw size={13} aria-hidden="true" />
          Restart
        </button>
      </section>
    );
  }

  if (status === 'error') {
    return (
      <section className="update-notice" aria-label="Update problem">
        <div className="update-notice-head">
          <strong>{state.latestVersion ? 'Update failed' : 'Update check failed'}</strong>
        </div>
        <p>{state.message || 'Check your internet connection.'}</p>
        <button
          type="button"
          className="btn btn-secondary btn-sm update-notice-btn"
          onClick={onRetry}
        >
          <RotateCw size={13} aria-hidden="true" />
          Retry
        </button>
      </section>
    );
  }

  // available, downloading and installing are all quiet background work.
  const installing = status === 'installing';
  return (
    <section className="update-notice" aria-label="Update in progress">
      <div className="update-notice-head">
        <LoaderCircle size={13} className="spin" aria-hidden="true" />
        <strong>{installing ? `Restarting${version ? ` to ${version.trim()}` : ''}` : `Downloading update${version}`}</strong>
      </div>
      {installing ? null : (
        <div className="update-notice-bar" aria-hidden="true">
          <span style={{ width: `${Math.max(4, percent)}%` }} />
        </div>
      )}
      <p>{installing ? 'Oninon opens again in a moment.' : `${percent}% · Keep using Oninon.`}</p>
    </section>
  );
}
