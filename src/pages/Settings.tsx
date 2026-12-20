import {
  Bug,
  ExternalLink,
  Gauge,
  Info,
  LogIn,
  LogOut,
  MonitorPlay,
  Music2,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  UserRound,
  Volume2,
} from 'lucide-react';
import type { AppInfo, Quality } from '../types';
import { QUALITY_LABELS } from '../lib/scene';
import { apiOrigin, authAvailable, signInUrl, signOutUrl } from '../lib/api';
import { isDesktopApp, platformLabel } from '../lib/bridge';
import { isMusicSupported, unlockMusic } from '../lib/music';
import { useAccount } from '../state/AccountContext';
import { useLibrary } from '../state/LibraryContext';

interface SettingsPageProps {
  info: AppInfo | null;
  onShowIntro: () => void;
  onOpenErrors: () => void;
}

export function SettingsPage({ info, onShowIntro, onOpenErrors }: SettingsPageProps) {
  const { settings, updateSettings } = useLibrary();
  const { user, loading, available, displayName } = useAccount();
  const musicSupported = isMusicSupported();
  const hostedUrl = `${apiOrigin}/#settings`;

  const toggleMusic = () => {
    const next = !settings.musicEnabled;
    if (next) unlockMusic();
    void updateSettings({ musicEnabled: next });
  };

  return (
    <div className="page settings-page">
      <header className="page-head">
        <div className="head-copy">
          <span className="eyebrow">
            <SettingsIcon size={13} aria-hidden="true" />
            SETTINGS
          </span>
          <h1>Settings</h1>
          <p className="head-sub">
            Your account, wallpaper defaults, background music and the introduction. Changes save
            on this device right away.
          </p>
        </div>
      </header>

      <div className="settings-grid">
        <section className="settings-card" aria-labelledby="account-heading">
          <div className="settings-card-head">
            <span className="settings-icon" aria-hidden="true">
              <UserRound size={18} />
            </span>
            <div>
              <h2 id="account-heading">Account</h2>
              <p>Sign in with Google or GitHub to share scenes in the Community.</p>
            </div>
          </div>

          {user ? (
            <div className="account-card">
              <div className="account-identity">
                {user.picture ? (
                  <img
                    className="account-avatar"
                    src={user.picture}
                    alt=""
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="account-avatar account-avatar-fallback" aria-hidden="true">
                    {displayName.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="account-copy">
                  <strong>{displayName}</strong>
                  {user.email ? <span>{user.email}</span> : <span>Signed in with Freebuff</span>}
                </div>
              </div>
              <form method="post" action={signOutUrl()}>
                <button type="submit" className="btn btn-secondary btn-sm">
                  <LogOut size={14} aria-hidden="true" />
                  Sign out
                </button>
              </form>
            </div>
          ) : loading ? (
            <p className="settings-note">Checking your sign-in…</p>
          ) : available ? (
            <div className="account-signin">
              <a className="btn btn-primary" href={signInUrl('/#settings')}>
                <LogIn size={15} aria-hidden="true" />
                Sign in with Freebuff
              </a>
              <p className="settings-note">
                On the next screen, choose <strong>Google</strong>, <strong>GitHub</strong> or{' '}
                <strong>Apple</strong>. Freebuff keeps your password private; Oninon only sees your
                name, email and picture.
              </p>
            </div>
          ) : (
            <div className="account-unavailable">
              <p className="settings-note">
                {isDesktopApp
                  ? 'Sign in is available in the hosted web app. Open this address in your browser to sign in and share scenes:'
                  : 'Sign in is available in the hosted web app. Open this address in your browser:'}
              </p>
              <a className="settings-link" href={hostedUrl} target="_blank" rel="noreferrer">
                {hostedUrl}
                <ExternalLink size={13} aria-hidden="true" />
              </a>
              <p className="settings-note">
                The desktop app and other copies of the site can still browse and use Community
                scenes without an account.
              </p>
            </div>
          )}
          <p className="settings-fineprint">
            <ShieldCheck size={13} aria-hidden="true" />
            Sign-in uses secure OpenID Connect (authorization code + PKCE). Oninon never sees your
            Google or GitHub password.
          </p>
        </section>

        <section className="settings-card" aria-labelledby="wallpaper-heading">
          <div className="settings-card-head">
            <span className="settings-icon" aria-hidden="true">
              <MonitorPlay size={18} />
            </span>
            <div>
              <h2 id="wallpaper-heading">Wallpaper defaults</h2>
              <p>The mode and size Oninon uses when you apply or export a scene.</p>
            </div>
          </div>

          <div className="settings-field">
            <span className="select-label">Default mode</span>
            <div className="mode-switch" role="group" aria-label="Default wallpaper mode">
              <button
                type="button"
                className={settings.mode === 'live' ? 'is-active' : ''}
                aria-pressed={settings.mode === 'live'}
                onClick={() => void updateSettings({ mode: 'live' })}
              >
                <MonitorPlay size={15} aria-hidden="true" />
                Live desktop
              </button>
              <button
                type="button"
                className={settings.mode === 'still' ? 'is-active' : ''}
                aria-pressed={settings.mode === 'still'}
                onClick={() => void updateSettings({ mode: 'still' })}
              >
                Still image
              </button>
            </div>
          </div>

          <label className="settings-field select-field">
            <span className="select-label">Still image &amp; export size</span>
            <div className="select-wrap">
              <select
                value={String(settings.quality)}
                onChange={(event) =>
                  void updateSettings({ quality: Number(event.target.value) as Quality })
                }
              >
                {([1080, 1440, 2160] as Quality[]).map((quality) => (
                  <option key={quality} value={quality}>
                    {QUALITY_LABELS[quality]}
                  </option>
                ))}
              </select>
            </div>
          </label>

          <div className="toggle-row">
            <div className="toggle-copy">
              <strong>Live wallpapers at 60 FPS</strong>
              <span>
                The live desktop and the Studio preview render at 60 frames per second. Gallery
                cards animate only while you can see them.
              </span>
            </div>
            <Gauge size={18} aria-hidden="true" />
          </div>
        </section>

        <section className="settings-card" aria-labelledby="music-heading">
          <div className="settings-card-head">
            <span className="settings-icon" aria-hidden="true">
              <Music2 size={18} />
            </span>
            <div>
              <h2 id="music-heading">Background music</h2>
              <p>A soft ambient pad while Oninon is open. Off by default.</p>
            </div>
          </div>

          <div className="toggle-row">
            <div className="toggle-copy">
              <strong>Play background music</strong>
              <span>
                Made live in the app, with no downloads. It stops when you turn it off or close the
                app.
              </span>
            </div>
            <button
              type="button"
              className={`switch${settings.musicEnabled ? ' is-on' : ''}`}
              role="switch"
              aria-checked={settings.musicEnabled}
              aria-label="Play background music"
              onClick={toggleMusic}
              disabled={!musicSupported}
            >
              <span className="switch-thumb" />
            </button>
          </div>

          <div className={`settings-field${settings.musicEnabled ? '' : ' is-muted'}`}>
            <div className="settings-range-head">
              <span className="select-label">
                <Volume2 size={13} aria-hidden="true" /> Volume
              </span>
              <span className="slider-value">{Math.round(settings.musicVolume * 100)}%</span>
            </div>
            <input
              type="range"
              className="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(settings.musicVolume * 100)}
              style={{ ['--fill' as string]: `${Math.round(settings.musicVolume * 100)}%` }}
              aria-label="Background music volume"
              onChange={(event) =>
                void updateSettings({ musicVolume: Number(event.target.value) / 100 })
              }
              disabled={!musicSupported}
            />
          </div>
          {!musicSupported ? (
            <p className="settings-note">
              This browser does not support Web Audio, so music cannot play here.
            </p>
          ) : (
            <p className="settings-note">
              If you hear nothing, click once inside the window and check your system volume.
            </p>
          )}
        </section>

        <section className="settings-card" aria-labelledby="help-heading">
          <div className="settings-card-head">
            <span className="settings-icon" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <div>
              <h2 id="help-heading">Help &amp; about</h2>
              <p>See the tour again, report an error, or check which version you run.</p>
            </div>
          </div>

          <div className="settings-actions">
            <button type="button" className="btn btn-secondary" onClick={onShowIntro}>
              <Sparkles size={15} aria-hidden="true" />
              Show introduction again
            </button>
            <button type="button" className="btn btn-secondary" onClick={onOpenErrors}>
              <Bug size={15} aria-hidden="true" />
              Open Errors &amp; Helper
            </button>
          </div>

          <div className="settings-about">
            <Info size={14} aria-hidden="true" />
            <span>
              Oninon {info?.version ? `v${info.version}` : ''} ·{' '}
              {info ? platformLabel(info.platform) : 'Starting…'}
              {info?.arch ? ` · ${info.arch}` : ''}
              {authAvailable ? '' : isDesktopApp ? ' · desktop app' : ' · browser version'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
