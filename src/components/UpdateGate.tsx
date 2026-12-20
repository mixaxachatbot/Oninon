import { LoaderCircle, RotateCw } from 'lucide-react';
import type { UpdateState } from '../types';
import { Logo } from './Logo';

interface UpdateGateProps {
  state: UpdateState;
  onRetry?: () => void;
}

const TITLES: Record<UpdateState['status'], string> = {
  checking: 'Checking for updates',
  current: 'Up to date',
  available: 'Update found',
  downloading: 'Downloading update',
  installing: 'Installing update',
  error: 'Update check failed',
};

/**
 * Full-screen blocker for the desktop app. Oninon cannot be used until it runs the
 * newest release, so this screen has no skip button. The update runs by itself;
 * Retry only shows when the check or install failed.
 */
export function UpdateGate({ state, onRetry }: UpdateGateProps) {
  const progress = Math.max(0, Math.min(1, state.progress || 0));
  const percent = Math.round(progress * 100);
  const busy =
    state.status === 'checking' ||
    state.status === 'available' ||
    state.status === 'downloading' ||
    state.status === 'installing';
  const hasNewer =
    Boolean(state.latestVersion) &&
    state.latestVersion !== state.currentVersion &&
    state.status !== 'checking';
  const barWidth =
    state.status === 'downloading'
      ? `${percent}%`
      : state.status === 'checking'
        ? '35%'
        : state.status === 'available'
          ? '50%'
          : state.status === 'installing'
            ? `${Math.max(95, percent)}%`
            : '0%';

  return (
    <div className="update-gate" role="status" aria-live="polite">
      <div className="update-card">
        <Logo size={46} />
        <span className="eyebrow">Oninon update</span>
        <h1>{TITLES[state.status]}</h1>
        <p className="update-versions">
          {hasNewer ? (
            <>
              Version {state.currentVersion || '…'} <span aria-hidden="true">→</span>{' '}
              {state.latestVersion}
            </>
          ) : state.currentVersion && state.status !== 'checking' ? (
            <>Version {state.currentVersion}</>
          ) : (
            '\u00a0'
          )}
        </p>
        <div
          className={`update-progress${busy ? ' is-busy' : ''}`}
          role="progressbar"
          aria-label="Update progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={state.status === 'downloading' ? percent : undefined}
        >
          <span style={{ width: barWidth }} />
        </div>
        <p className="update-message">
          {state.message ||
            'Oninon updates itself before it opens. Keep the computer online for a moment; the app restarts when the update is ready.'}
        </p>
        {state.status === 'error' && onRetry ? (
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            <RotateCw size={15} aria-hidden="true" /> Retry update
          </button>
        ) : null}
        {state.status === 'error' ? (
          <p className="update-note">
            Oninon stays locked until the newest version is installed.
          </p>
        ) : null}
        {busy ? (
          <p className="update-busy">
            <LoaderCircle size={14} className="spin" aria-hidden="true" />
            The app opens as soon as the update is done.
          </p>
        ) : null}
      </div>
    </div>
  );
}
