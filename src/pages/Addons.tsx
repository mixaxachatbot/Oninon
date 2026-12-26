import { useCallback, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Info,
  LoaderCircle,
  MonitorSmartphone,
  Palette,
  Puzzle,
  RotateCcw,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import type { AppInfo } from '../types';
import {
  ADDONS,
  ADDON_PLATFORMS,
  accentColorRegFile,
  downloadAddonScript,
  platformName,
  type AddonDef,
  type AddonPlatform,
} from '../lib/pcTuning';
import { bridge, isDesktopApp } from '../lib/bridge';
import { useToast } from '../state/ToastContext';

interface AddonsPageProps {
  info: AppInfo | null;
}

type Filter = 'all' | AddonPlatform;
type AddonStatus = { kind: 'ok' | 'error'; text: string };

const STORAGE_KEY = 'oninon:addons-applied';

function readApplied(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function writeApplied(applied: Record<string, boolean>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(applied));
  } catch {
    // The switch still works for this session.
  }
}

function scriptKind(addon: AddonDef): string {
  if (addon.platform === 'win32') return 'Download .reg';
  if (addon.platform === 'darwin') return 'Download .command';
  return 'Download .sh';
}

const ACCENT_PRESETS = ['#e0457b', '#ff7a1a', '#f5c518', '#2ecc71', '#18c2d8', '#3b82f6', '#8b5cf6', '#ffffff'];

export function AddonsPage({ info }: AddonsPageProps) {
  const pushToast = useToast();
  const [accentHex, setAccentHex] = useState('#3b82f6');
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [applied, setApplied] = useState<Record<string, boolean>>(readApplied);
  const [status, setStatus] = useState<Record<string, AddonStatus>>({});

  const devicePlatform = info?.platform ?? '';
  const isDesktop = Boolean(info?.isDesktop) || isDesktopApp;

  const visible = useMemo(
    () => (filter === 'all' ? ADDONS : ADDONS.filter((addon) => addon.platform === filter)),
    [filter],
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: ADDONS.length };
    for (const platform of ADDON_PLATFORMS) {
      map[platform.id] = ADDONS.filter((addon) => addon.platform === platform.id).length;
    }
    return map;
  }, []);

  const downloadAccent = useCallback(() => {
    const blob = new Blob([accentColorRegFile(accentHex)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `oninon-accent-${accentHex.replace('#', '')}-windows.reg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    pushToast({
      kind: 'info',
      title: 'Colour file saved',
      detail: 'Double-click the .reg file to set the colour. Sign out or restart Explorer to see it everywhere.',
    });
  }, [accentHex, pushToast]);

  const handleDownload = useCallback(
    (addon: AddonDef) => {
      const enable = !applied[addon.id];
      downloadAddonScript(addon, enable);
      pushToast({
        kind: 'info',
        title: addon.scriptName,
        detail:
          addon.platform === 'win32'
            ? 'Double-click the .reg file to apply it, then restart Explorer or sign out.'
            : addon.platform === 'darwin'
              ? 'Double-click the downloaded file in Finder to run it.'
              : 'Run it in a terminal with: sh ' + addon.scriptName,
      });
    },
    [applied, pushToast],
  );

  const handleApply = useCallback(
    async (addon: AddonDef) => {
      if (busy) return;
      const enable = !applied[addon.id];
      setBusy(addon.id);
      try {
        const result = await bridge.runAddon(addon.id, enable);
        if (result.ok) {
          const next = { ...applied, [addon.id]: enable };
          setApplied(next);
          writeApplied(next);
          const text = result.message || (enable ? 'Add-on is on.' : 'Add-on is off.');
          setStatus((current) => ({ ...current, [addon.id]: { kind: 'ok', text } }));
          pushToast({ kind: 'success', title: addon.title, detail: text });
        } else {
          const text = result.message || 'The add-on could not be applied.';
          setStatus((current) => ({ ...current, [addon.id]: { kind: 'error', text } }));
          pushToast({ kind: 'error', title: `${addon.title} did not apply`, detail: text });
        }
      } catch (error) {
        const text = error instanceof Error && error.message ? error.message : 'Try again.';
        setStatus((current) => ({ ...current, [addon.id]: { kind: 'error', text } }));
        pushToast({ kind: 'error', title: `${addon.title} did not apply`, detail: text });
      } finally {
        setBusy(null);
      }
    },
    [applied, busy, pushToast],
  );

  const forgetApplied = () => {
    setApplied({});
    writeApplied({});
    setStatus({});
    pushToast({
      kind: 'info',
      title: 'Add-on switches reset',
      detail: 'Oninon forgot which add-ons you applied. Your system settings did not change.',
    });
  };

  const deviceLabel = isDesktop && devicePlatform ? platformName(devicePlatform) : '';

  return (
    <div className="page addons-page">
      <header className="page-head">
        <div className="head-copy">
          <span className="eyebrow">
            <Puzzle size={13} aria-hidden="true" />
            ADD-ONS
          </span>
          <h1>Add-ons for your desktop</h1>
          <p className="head-sub">
            Small extras for Windows, Linux and macOS: transparent taskbar, auto-hide Dock, dark
            mode, faster animations and more. Apply them with one click in the desktop app, or
            download the script and run it yourself.
          </p>
        </div>
        <div className="head-actions">
          <span className="addon-device-chip">
            <MonitorSmartphone size={14} aria-hidden="true" />
            {deviceLabel ? `This computer: ${deviceLabel}` : 'You are on the website'}
          </span>
        </div>
      </header>

      <div className="addon-hint">
        <Info size={16} aria-hidden="true" />
        <p>
          <strong>How it works:</strong> each add-on changes one setting in your user account, so
          no administrator password is needed. In the desktop app, press <em>Apply</em> (or{' '}
          <em>Turn off</em>). On the website, download the script and run it. Every add-on can be
          undone. Taskbar add-ons on Windows restart Explorer, which closes open File Explorer
          windows.
        </p>
      </div>

      <section className="addon-rgb" aria-labelledby="addon-rgb-title">
        <div className="addon-rgb-head">
          <span className="addon-badge addon-badge-win32">Windows</span>
          <h2 id="addon-rgb-title">
            <Palette size={16} aria-hidden="true" /> Accent colour picker
          </h2>
          <p className="addon-blurb">
            Pick one colour for the Windows taskbar, Start menu and window borders. Use it with
            your RGB software, or set it here.
          </p>
        </div>
        <div className="addon-rgb-row">
          <input
            type="color"
            value={accentHex}
            onChange={(event) => setAccentHex(event.target.value)}
            aria-label="Accent colour"
            className="addon-rgb-input"
          />
          <span className="addon-rgb-code">{accentHex.toUpperCase()}</span>
          <div className="addon-rgb-swatches" role="group" aria-label="Colour presets">
            {ACCENT_PRESETS.map((color) => (
              <button
                key={color}
                type="button"
                className="addon-rgb-swatch"
                style={{ background: color }}
                onClick={() => setAccentHex(color)}
                aria-label={`Use ${color}`}
              />
            ))}
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => downloadAccent()}
          >
            <Download size={14} aria-hidden="true" />
            Download colour .reg
          </button>
        </div>
      </section>

      <div className="section-heading addon-toolbar">
        <h2>
          {visible.length} add-on{visible.length === 1 ? '' : 's'}
        </h2>
        <div className="toolbar-right">
          <div className="kind-switch" role="group" aria-label="Filter add-ons by system">
            <button
              type="button"
              className={filter === 'all' ? 'is-active' : ''}
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
            >
              All · {counts.all}
            </button>
            {ADDON_PLATFORMS.map((platform) => (
              <button
                key={platform.id}
                type="button"
                className={filter === platform.id ? 'is-active' : ''}
                aria-pressed={filter === platform.id}
                onClick={() => setFilter(platform.id)}
              >
                {platform.label} · {counts[platform.id]}
              </button>
            ))}
          </div>
          {isDesktop ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={forgetApplied}>
              <RotateCcw size={14} aria-hidden="true" />
              Reset switches
            </button>
          ) : null}
        </div>
      </div>

      <div className="addon-grid">
        {visible.map((addon) => {
          const isOn = Boolean(applied[addon.id]);
          const isBusy = busy === addon.id;
          const matchesDevice = Boolean(devicePlatform) && addon.platform === devicePlatform;
          const state = status[addon.id];
          return (
            <article key={addon.id} className={`addon-card${isOn ? ' is-on' : ''}`}>
              <div className="addon-badges">
                <span className={`addon-badge addon-badge-${addon.platform}`}>
                  {platformName(addon.platform)}
                </span>
                <span className="addon-badge addon-badge-group">{addon.group}</span>
                {isOn ? (
                  <span className="addon-badge addon-badge-on">
                    <Check size={12} aria-hidden="true" />
                    On
                  </span>
                ) : null}
              </div>
              <h3>{addon.title}</h3>
              <p className="addon-blurb">{addon.blurb}</p>
              <p className="addon-detail">{addon.detail}</p>
              {addon.note ? <p className="addon-note">{addon.note}</p> : null}
              {state ? (
                <p className={`addon-status is-${state.kind}`} role={state.kind === 'error' ? 'alert' : 'status'}>
                  {state.kind === 'error' ? (
                    <TriangleAlert size={14} aria-hidden="true" />
                  ) : (
                    <Check size={14} aria-hidden="true" />
                  )}
                  <span>{state.text}</span>
                </p>
              ) : null}
              <div className="addon-actions">
                {isDesktop ? (
                  matchesDevice ? (
                    <button
                      type="button"
                      className={`btn btn-sm ${isOn ? 'btn-secondary' : 'btn-primary'}`}
                      onClick={() => void handleApply(addon)}
                      disabled={isBusy || Boolean(busy)}
                    >
                      {isBusy ? (
                        <LoaderCircle size={14} className="spin" aria-hidden="true" />
                      ) : isOn ? (
                        <Undo2 size={14} aria-hidden="true" />
                      ) : null}
                      {isBusy ? 'Working…' : isOn ? addon.offLabel : addon.onLabel}
                    </button>
                  ) : (
                    <span className="addon-other-os">
                      Needs {platformName(addon.platform)}
                    </span>
                  )
                ) : null}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm addon-download"
                  onClick={() => handleDownload(addon)}
                  aria-label={`${isOn ? 'Download undo script for' : 'Download script for'} ${addon.title}`}
                >
                  <Download size={14} aria-hidden="true" />
                  {isOn ? 'Download undo script' : scriptKind(addon)}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {!isDesktop ? (
        <div className="addon-foot">
          <p>
            <strong>Want one-click apply?</strong> Open this page in the Oninon desktop app for
            Windows, macOS or Linux. The add-ons live inside the app, so the same list is on the
            website and in every build.
          </p>
        </div>
      ) : null}
    </div>
  );
}
