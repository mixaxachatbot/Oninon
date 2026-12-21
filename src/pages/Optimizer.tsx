import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Cpu,
  Gauge,
  Info,
  LoaderCircle,
  MemoryStick,
  Monitor,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import type { AppInfo, OptimizerInfoResult } from '../types';
import { bridge, isDesktopApp, platformLabel } from '../lib/bridge';
import { applyMusic } from '../lib/music';
import { clearPreviewCache } from '../lib/previewCache';
import {
  MONITOR_TYPES,
  RESOLUTION_PRESETS,
  STRENGTHS,
  applyFakeOledToDocument,
  aspectLabel,
  loadFakeOledSettings,
  oledFilter,
  sanitizeProfile,
  saveFakeOledSettings,
  tuneFakeOled,
  type FakeOledProfile,
  type FakeOledSettings,
  type MonitorType,
  type OledStrength,
} from '../lib/fakeOled';
import { useToast } from '../state/ToastContext';

interface OptimizerProps {
  info: AppInfo | null;
}

const PERF_KEY = 'oninon:perf-mode';

const CHECK_GUIDE: { os: string; label: string; steps: string[] }[] = [
  {
    os: 'win32',
    label: 'Windows',
    steps: [
      'Open Settings → System → Display → Advanced display.',
      'Read the display name (for example "LG 27GP850") and the resolution at the top.',
      'The panel type (IPS, VA, TN, Mini-LED) is in the monitor specs on the maker\'s website or the box. Search the model name + "panel type".',
      'The screen size in inches is in the specs too (for example 27 inch). You can also measure the diagonal with a tape.',
    ],
  },
  {
    os: 'darwin',
    label: 'macOS',
    steps: [
      'Open the Apple menu → System Settings → Displays.',
      'Read the resolution and refresh rate. A MacBook panel is called "Built-in Retina Display".',
      'For the exact size, open Apple menu → About This Mac → More Info. MacBook Air 13/15 inch and MacBook Pro 14/16 inch are listed there.',
      'Built-in MacBook panels are IPS or Mini-LED (Liquid Retina XDR on the 14 and 16 inch MacBook Pro). External monitors show their own name.',
    ],
  },
  {
    os: 'linux',
    label: 'Linux',
    steps: [
      'Open Settings → Displays (GNOME) or System Settings → Display (KDE, Xfce) to see the resolution.',
      'In a terminal run: xrandr --verbose (X11) or wlr-randr (Wayland) to see the monitor name and modes.',
      'Run: xrandr --props | grep -i "EDID" or open the monitor\'s menu to find the model.',
      'Look up the model name + "panel type" for IPS, VA, TN or OLED, and check the size in the specs.',
    ],
  },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function OptimizerPage({ info }: OptimizerProps) {
  const pushToast = useToast();
  const [sysInfo, setSysInfo] = useState<OptimizerInfoResult | null>(null);
  const [oled, setOled] = useState<FakeOledSettings>(() => loadFakeOledSettings());
  const [oledBusy, setOledBusy] = useState(false);
  const [oledMessage, setOledMessage] = useState('');
  const [showCheck, setShowCheck] = useState(false);
  const [perfMode, setPerfMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PERF_KEY) === 'on';
    } catch {
      return false;
    }
  });
  const [cleaning, setCleaning] = useState<string | null>(null);
  const [cleanStatus, setCleanStatus] = useState<Record<string, string>>({});

  const devicePlatform = info?.platform ?? 'web';
  const isDesktop = Boolean(info?.isDesktop) || isDesktopApp;
  const tuning = useMemo(() => tuneFakeOled(oled.profile, oled.strength), [oled.profile, oled.strength]);

  useEffect(() => {
    let active = true;
    bridge
      .optimizerInfo()
      .then((result) => {
        if (active) setSysInfo(result);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // The look follows the settings right away, so the live preview and the app walls match.
  useEffect(() => {
    applyFakeOledToDocument(oled);
  }, [oled]);

  // Keep the desktop overlay in step with the strength and monitor settings.
  useEffect(() => {
    if (!oled.enabled) return;
    const timer = window.setTimeout(() => {
      void bridge
        .setFakeOled({ enabled: true, dim: tuning.dim, vignette: tuning.vignette })
        .catch(() => undefined);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [oled.enabled, tuning.dim, tuning.vignette]);

  // Performance mode: stop the aurora and shimmer motion, and pause background music.
  useEffect(() => {
    const root = document.documentElement;
    if (perfMode) root.dataset.perf = 'on';
    else delete root.dataset.perf;
    if (perfMode) applyMusic(false, 0);
    try {
      localStorage.setItem(PERF_KEY, perfMode ? 'on' : 'off');
    } catch {
      // The switch still works for this session.
    }
  }, [perfMode]);

  const updateProfile = useCallback((patch: Partial<FakeOledProfile>) => {
    setOled((current) => ({ ...current, profile: { ...current.profile, ...patch } }));
  }, []);

  const toggleOled = useCallback(async () => {
    if (oledBusy) return;
    const next: FakeOledSettings = { ...oled, enabled: !oled.enabled };
    const nextTuning = tuneFakeOled(next.profile, next.strength);
    setOledBusy(true);
    setOledMessage('');
    try {
      const result = await bridge.setFakeOled({
        enabled: next.enabled,
        dim: nextTuning.dim,
        vignette: nextTuning.vignette,
      });
      saveFakeOledSettings(next);
      setOled(next);
      applyFakeOledToDocument(next);
      const text =
        result.message ||
        (result.ok
          ? next.enabled
            ? 'Fake OLED is on.'
            : 'Fake OLED is off.'
          : 'The Fake OLED overlay could not start.');
      setOledMessage(text);
      if (result.ok) {
        pushToast({
          kind: 'success',
          title: next.enabled ? 'Fake OLED is on' : 'Fake OLED is off',
          detail: text,
        });
      } else {
        pushToast({ kind: 'error', title: 'Screen overlay did not start', detail: text });
      }
    } catch (error) {
      const text = error instanceof Error && error.message ? error.message : 'Try again.';
      setOledMessage(text);
      pushToast({ kind: 'error', title: 'Fake OLED did not change', detail: text });
    } finally {
      setOledBusy(false);
    }
  }, [oled, oledBusy, pushToast]);

  const setStrength = useCallback((strength: OledStrength) => {
    setOled((current) => ({ ...current, strength }));
  }, []);

  const runClean = useCallback(
    async (target: 'cache' | 'temp' | 'app') => {
      if (cleaning) return;
      setCleaning(target);
      try {
        if (target === 'cache') {
          const removed = await clearPreviewCache();
          const text =
            removed > 0
              ? `Cleared ${removed} cached preview${removed === 1 ? '' : 's'}.`
              : 'The preview cache is already empty.';
          setCleanStatus((current) => ({ ...current, cache: text }));
          pushToast({ kind: 'success', title: 'Preview cache cleared', detail: text });
          return;
        }
        const result = await bridge.optimizerClean(target);
        if (result.ok) {
          const text = `${formatBytes(result.freedBytes ?? 0)} freed${
            result.removed ? ` · ${result.removed} item${result.removed === 1 ? '' : 's'} removed` : ''
          }.`;
          setCleanStatus((current) => ({
            ...current,
            [target]: result.message ? `${text} ${result.message}` : text,
          }));
          pushToast({
            kind: 'success',
            title: target === 'temp' ? 'Temporary files cleaned' : 'App files cleaned',
            detail: text,
          });
        } else {
          const text = result.message || 'The clean-up could not run.';
          setCleanStatus((current) => ({ ...current, [target]: text }));
          pushToast({ kind: 'error', title: 'Clean-up failed', detail: text });
        }
      } catch (error) {
        const text = error instanceof Error && error.message ? error.message : 'Try again.';
        setCleanStatus((current) => ({ ...current, [target]: text }));
        pushToast({ kind: 'error', title: 'Clean-up failed', detail: text });
      } finally {
        setCleaning(null);
      }
    },
    [cleaning, pushToast],
  );

  const cores = sysInfo?.cores || (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 0);
  const memoryLabel = sysInfo?.memoryMb
    ? `${(sysInfo.memoryMb / 1024).toFixed(1)} GB`
    : (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      ? `≈ ${(navigator as Navigator & { deviceMemory?: number }).deviceMemory} GB`
      : '—';
  const freeMemoryLabel =
    sysInfo?.freeMemoryMb && sysInfo.freeMemoryMb > 0
      ? `${(sysInfo.freeMemoryMb / 1024).toFixed(1)} GB free now`
      : '';
  const profile = oled.profile;
  const profileLabel = profile.name.trim() || MONITOR_TYPES.find((t) => t.id === profile.type)?.label || 'Display';
  const currentType = MONITOR_TYPES.find((t) => t.id === profile.type) ?? MONITOR_TYPES[0];

  return (
    <div className="page optimizer-page">
      <header className="page-head">
        <div className="head-copy">
          <span className="eyebrow">
            <Gauge size={13} aria-hidden="true" />
            OPTIMIZER
          </span>
          <h1>PC Optimizer</h1>
          <p className="head-sub">
            Clean up, speed up and tune your screen. Everything runs on your computer, and
            nothing leaves it.
          </p>
        </div>
        <div className="head-actions">
          <button
            type="button"
            className={`btn ${perfMode ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setPerfMode((current) => !current)}
            aria-pressed={perfMode}
          >
            <Zap size={15} aria-hidden="true" />
            {perfMode ? 'Performance mode: on' : 'Performance mode'}
          </button>
        </div>
      </header>

      <div className="opt-stats">
        <article className="opt-stat">
          <span className="opt-stat-icon" aria-hidden="true">
            <Monitor size={18} />
          </span>
          <div>
            <span className="opt-stat-label">Device</span>
            <strong>{platformLabel(devicePlatform)}</strong>
            <small>{isDesktop ? `Desktop app${info?.arch ? ` · ${info.arch}` : ''}` : 'Website'}</small>
          </div>
        </article>
        <article className="opt-stat">
          <span className="opt-stat-icon" aria-hidden="true">
            <Cpu size={18} />
          </span>
          <div>
            <span className="opt-stat-label">CPU threads</span>
            <strong>{cores || '—'}</strong>
            <small>{perfMode ? 'Performance mode is on' : 'Available to apps'}</small>
          </div>
        </article>
        <article className="opt-stat">
          <span className="opt-stat-icon" aria-hidden="true">
            <MemoryStick size={18} />
          </span>
          <div>
            <span className="opt-stat-label">Memory</span>
            <strong>{memoryLabel}</strong>
            <small>{freeMemoryLabel || 'Total system memory'}</small>
          </div>
        </article>
        <article className={`opt-stat${oled.enabled ? ' is-on' : ''}`}>
          <span className="opt-stat-icon" aria-hidden="true">
            <Sparkles size={18} />
          </span>
          <div>
            <span className="opt-stat-label">Fake OLED</span>
            <strong>{oled.enabled ? 'On' : 'Off'}</strong>
            <small>
              {profileLabel} · {profile.width} × {profile.height}
            </small>
          </div>
        </article>
      </div>

      <section className="opt-card" aria-labelledby="clean-heading">
        <div className="opt-card-head">
          <span className="settings-icon" aria-hidden="true">
            <Trash2 size={18} />
          </span>
          <div>
            <h2 id="clean-heading">Clean-up and speed</h2>
            <p>
              Clear old files and make Oninon lighter. Performance mode turns off the heavy
              background animation and pauses music.
            </p>
          </div>
        </div>
        <div className="opt-actions">
          <div className="opt-action">
            <div>
              <strong>Preview cache</strong>
              <span>Saved gallery thumbnails. They are drawn again the next time you open Explore.</span>
              {cleanStatus.cache ? <em className="opt-action-status">{cleanStatus.cache}</em> : null}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void runClean('cache')}
              disabled={Boolean(cleaning)}
            >
              {cleaning === 'cache' ? (
                <LoaderCircle size={14} className="spin" aria-hidden="true" />
              ) : (
                <RotateCcw size={14} aria-hidden="true" />
              )}
              Clear cache
            </button>
          </div>
          <div className="opt-action">
            <div>
              <strong>Temporary files</strong>
              <span>
                Files in your user temp folder that are older than one day, from every app.
                Files in use are skipped.
              </span>
              {cleanStatus.temp ? <em className="opt-action-status">{cleanStatus.temp}</em> : null}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void runClean('temp')}
              disabled={Boolean(cleaning)}
            >
              {cleaning === 'temp' ? (
                <LoaderCircle size={14} className="spin" aria-hidden="true" />
              ) : (
                <Trash2 size={14} aria-hidden="true" />
              )}
              Clean temp files
            </button>
          </div>
          <div className="opt-action">
            <div>
              <strong>Oninon app files</strong>
              <span>
                Old wallpaper copies and the app cache. The newest wallpaper stays.
              </span>
              {cleanStatus.app ? <em className="opt-action-status">{cleanStatus.app}</em> : null}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void runClean('app')}
              disabled={Boolean(cleaning)}
            >
              {cleaning === 'app' ? (
                <LoaderCircle size={14} className="spin" aria-hidden="true" />
              ) : (
                <Palette size={14} aria-hidden="true" />
              )}
              Clean app files
            </button>
          </div>
        </div>
        {!isDesktop ? (
          <p className="opt-footnote">
            <Info size={13} aria-hidden="true" />
            Disk clean-up and the whole-screen overlay run in the desktop app. This page still
            clears the Oninon preview cache and tunes previews in your browser.
          </p>
        ) : null}
      </section>

      <section className="oled-card" id="fake-oled" aria-labelledby="oled-heading">
        <div className="oled-head">
          <div>
            <span className="eyebrow">
              <Sparkles size={13} aria-hidden="true" />
              FAKE OLED
            </span>
            <h2 id="oled-heading">Make any screen look like OLED</h2>
            <p>
              Pick your monitor, enter its size, and Oninon tunes deep blacks, contrast and
              colour for that panel. In the desktop app a click-through overlay also deepens the
              whole screen, so every app looks closer to OLED.
            </p>
          </div>
          <span className={`oled-state${oled.enabled ? ' is-on' : ''}`}>
            <span className="status-dot" aria-hidden="true" />
            {oled.enabled ? 'Fake OLED is on' : 'Fake OLED is off'}
          </span>
        </div>

        <div className="oled-steps">
          <div className="oled-step">
            <div className="oled-step-head">
              <span className="oled-step-num" aria-hidden="true">
                1
              </span>
              <div>
                <h3>Which monitor do you have?</h3>
                <p>Choose the closest match. Your choice changes how strong the effect is.</p>
              </div>
            </div>
            <div className="oled-types" role="group" aria-label="Monitor type">
              {MONITOR_TYPES.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`oled-type${profile.type === entry.id ? ' is-active' : ''}`}
                  aria-pressed={profile.type === entry.id}
                  onClick={() => updateProfile({ type: entry.id as MonitorType })}
                >
                  <strong>{entry.label}</strong>
                  <span>{entry.note}</span>
                </button>
              ))}
            </div>
            <p className="oled-current-hint">
              <Info size={13} aria-hidden="true" />
              {currentType.hint}
            </p>
            <button
              type="button"
              className="btn btn-ghost btn-sm oled-check-toggle"
              onClick={() => setShowCheck((current) => !current)}
              aria-expanded={showCheck}
            >
              <ChevronDown
                size={14}
                aria-hidden="true"
                style={{ transform: showCheck ? 'rotate(180deg)' : undefined }}
              />
              {showCheck ? 'Hide how to check' : 'How to check your monitor'}
            </button>
            {showCheck ? (
              <div className="oled-check">
                {CHECK_GUIDE.map((guide) => (
                  <div
                    key={guide.os}
                    className={`oled-check-col${devicePlatform === guide.os ? ' is-device' : ''}`}
                  >
                    <h4>
                      {guide.label}
                      {devicePlatform === guide.os ? <span>Your system</span> : null}
                    </h4>
                    <ol>
                      {guide.steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="oled-step">
            <div className="oled-step-head">
              <span className="oled-step-num" aria-hidden="true">
                2
              </span>
              <div>
                <h3>Enter your display</h3>
                <p>Type the name, resolution and size from the display info you just checked.</p>
              </div>
            </div>
            <div className="oled-fields">
              <label className="oled-field oled-field-wide">
                <span>Monitor name</span>
                <input
                  type="text"
                  value={profile.name}
                  maxLength={60}
                  placeholder="e.g. LG 27GP850 or Built-in Retina Display"
                  onChange={(event) => updateProfile({ name: event.target.value })}
                />
              </label>
              <label className="oled-field">
                <span>Width (pixels)</span>
                <input
                  type="number"
                  min={320}
                  max={15360}
                  step={1}
                  value={profile.width}
                  onChange={(event) => updateProfile({ width: Number(event.target.value) || 0 })}
                  onBlur={() => updateProfile({ width: sanitizeProfile(profile).width })}
                />
              </label>
              <label className="oled-field">
                <span>Height (pixels)</span>
                <input
                  type="number"
                  min={240}
                  max={8640}
                  step={1}
                  value={profile.height}
                  onChange={(event) => updateProfile({ height: Number(event.target.value) || 0 })}
                  onBlur={() => updateProfile({ height: sanitizeProfile(profile).height })}
                />
              </label>
              <label className="oled-field">
                <span>Screen size (inches, diagonal)</span>
                <input
                  type="number"
                  min={5}
                  max={120}
                  step={0.1}
                  value={profile.diagonal}
                  onChange={(event) => updateProfile({ diagonal: Number(event.target.value) || 0 })}
                  onBlur={() => updateProfile({ diagonal: sanitizeProfile(profile).diagonal })}
                />
              </label>
            </div>
            <div className="oled-presets" role="group" aria-label="Resolution presets">
              {RESOLUTION_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={`chip${
                    profile.width === preset.width && profile.height === preset.height
                      ? ' is-active'
                      : ''
                  }`}
                  onClick={() => updateProfile({ width: preset.width, height: preset.height })}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="oled-readout">
              <div>
                <span>Pixel density</span>
                <strong>{tuning.ppi ? `${tuning.ppi} PPI` : '—'}</strong>
              </div>
              <div>
                <span>Pixel pitch</span>
                <strong>{tuning.pixelPitchMm ? `${tuning.pixelPitchMm} mm` : '—'}</strong>
              </div>
              <div>
                <span>Aspect</span>
                <strong>{aspectLabel(profile.width, profile.height)}</strong>
              </div>
              <div>
                <span>Resolution</span>
                <strong>
                  {profile.width} × {profile.height}
                </strong>
              </div>
            </div>
          </div>

          <div className="oled-step">
            <div className="oled-step-head">
              <span className="oled-step-num" aria-hidden="true">
                3
              </span>
              <div>
                <h3>Your Fake OLED profile</h3>
                <p>Strength changes how much black, contrast and colour Oninon adds.</p>
              </div>
            </div>
            <div className="oled-result">
              <div className="oled-sample" aria-hidden="true">
                <div className="oled-sample-scene" style={{ filter: oledFilter(tuning) }}>
                  <span className="oled-sample-glow" />
                  <span className="oled-sample-hill is-back" />
                  <span className="oled-sample-hill" />
                </div>
                <div className="oled-sample-dim" style={{ background: `rgba(0,0,0,${tuning.dim})` }} />
                <div
                  className="oled-sample-vig"
                  style={{
                    background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 48%, rgba(0,0,0,${tuning.vignette}) 100%)`,
                  }}
                />
                <span className="oled-sample-tag">
                  {profileLabel} · {profile.width} × {profile.height}
                </span>
              </div>
              <div className="oled-result-copy">
                <div className="oled-strengths" role="group" aria-label="Fake OLED strength">
                  {STRENGTHS.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={`oled-strength${oled.strength === entry.id ? ' is-active' : ''}`}
                      aria-pressed={oled.strength === entry.id}
                      onClick={() => setStrength(entry.id)}
                    >
                      <strong>{entry.label}</strong>
                      <span>{entry.note}</span>
                    </button>
                  ))}
                </div>
                <dl className="oled-metrics">
                  <div>
                    <dt>Screen dim</dt>
                    <dd>{Math.round(tuning.dim * 100)}%</dd>
                  </div>
                  <div>
                    <dt>Edge vignette</dt>
                    <dd>{Math.round(tuning.vignette * 100)}%</dd>
                  </div>
                  <div>
                    <dt>Wallpaper contrast</dt>
                    <dd>+{Math.round((tuning.contrast - 1) * 100)}%</dd>
                  </div>
                  <div>
                    <dt>Wallpaper colour</dt>
                    <dd>+{Math.round((tuning.saturation - 1) * 100)}%</dd>
                  </div>
                </dl>
              </div>
            </div>
            <div className="oled-cta">
              <button
                type="button"
                className={`btn btn-lg ${oled.enabled ? 'btn-danger-soft' : 'btn-primary'}`}
                onClick={() => void toggleOled()}
                disabled={oledBusy}
              >
                {oledBusy ? (
                  <LoaderCircle size={16} className="spin" aria-hidden="true" />
                ) : oled.enabled ? (
                  <RotateCcw size={16} aria-hidden="true" />
                ) : (
                  <Sparkles size={16} aria-hidden="true" />
                )}
                {oledBusy ? 'Working…' : oled.enabled ? 'Turn off Fake OLED' : 'Turn on Fake OLED'}
              </button>
              <p className="oled-note">
                {isDesktop
                  ? 'Oninon adds a click-through dark overlay over the whole screen and tunes Oninon wallpapers. Keep using the mouse and keyboard as usual: clicks pass through the overlay.'
                  : 'In the browser, Oninon filters its own previews and screens. The desktop app also adds the click-through overlay over the whole screen.'}
              </p>
            </div>
            {oledMessage ? (
              <p className="oled-message" role="status">
                <Check size={14} aria-hidden="true" />
                {oledMessage}
              </p>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
