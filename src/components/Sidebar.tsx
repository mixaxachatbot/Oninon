import {
  Bug,
  Compass,
  Gauge,
  Images,
  MonitorPlay,
  Puzzle,
  Settings,
  SlidersHorizontal,
  Square,
  Users,
} from 'lucide-react';
import type { AppInfo, UpdateState, WallpaperState } from '../types';
import { platformLabel } from '../lib/bridge';
import { useAccount } from '../state/AccountContext';
import { Logo } from './Logo';
import { UpdateNotice } from './UpdateNotice';

export type Page =
  | 'explore'
  | 'community'
  | 'studio'
  | 'library'
  | 'optimizer'
  | 'addons'
  | 'errors'
  | 'settings';

interface SidebarProps {
  page: Page;
  onNavigate: (page: Page) => void;
  info: AppInfo | null;
  liveState: WallpaperState;
  stoppingLive: boolean;
  onStopLive: () => void;
  sceneCount: number;
  assetCount: number;
  update: UpdateState | null;
  onRestartUpdate: () => void;
  onRetryUpdate: () => void;
}

const PRIMARY_ITEMS: { page: Page; label: string; icon: typeof Compass }[] = [
  { page: 'explore', label: 'Explore', icon: Compass },
  { page: 'community', label: 'Community', icon: Users },
  { page: 'studio', label: 'Studio', icon: SlidersHorizontal },
  { page: 'library', label: 'Library', icon: Images },
];

const SECONDARY_ITEMS: { page: Page; label: string; icon: typeof Compass }[] = [
  { page: 'optimizer', label: 'Optimizer', icon: Gauge },
  { page: 'addons', label: 'Add-ons', icon: Puzzle },
  { page: 'errors', label: 'Errors', icon: Bug },
  { page: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  page,
  onNavigate,
  info,
  liveState,
  stoppingLive,
  onStopLive,
  sceneCount,
  assetCount,
  update,
  onRestartUpdate,
  onRetryUpdate,
}: SidebarProps) {
  const { user, displayName } = useAccount();
  const libraryCount = sceneCount + assetCount;
  const isDesktop = Boolean(info?.isDesktop);
  const onChromebook = !isDesktop && info?.platform === 'chromeos';

  const renderItem = (item: { page: Page; label: string; icon: typeof Compass }) => {
    const Icon = item.icon;
    const active = page === item.page;
    return (
      <button
        key={item.page}
        type="button"
        className={`nav-item${active ? ' is-active' : ''}`}
        aria-current={active ? 'page' : undefined}
        onClick={() => onNavigate(item.page)}
      >
        <Icon size={18} strokeWidth={2} aria-hidden="true" />
        <span className="nav-label">{item.label}</span>
        {item.page === 'library' && libraryCount > 0 ? (
          <span className="nav-badge">{libraryCount}</span>
        ) : null}
      </button>
    );
  };

  return (
    <aside className="sidebar">
      <button type="button" className="brand" onClick={() => onNavigate('explore')} aria-label="Oninon home">
        <Logo size={38} />
        <span className="brand-copy">
          <span className="brand-name">Oninon</span>
          <span className="brand-sub">Wallpaper Studio</span>
        </span>
      </button>

      <nav className="nav" aria-label="Main">
        {PRIMARY_ITEMS.map(renderItem)}
      </nav>

      <div className="nav-divider" aria-hidden="true" />

      <nav className="nav nav-secondary" aria-label="Help and settings">
        {SECONDARY_ITEMS.map(renderItem)}
      </nav>

      <div className="sidebar-spacer" />

      <UpdateNotice state={update} onRestart={onRestartUpdate} onRetry={onRetryUpdate} />

      <section className={`desktop-card${liveState.live ? ' is-live' : ''}`} aria-label="Desktop status">
        <div className="desktop-card-head">
          {liveState.live ? (
            <span className="live-dot" aria-hidden="true" />
          ) : (
            <MonitorPlay size={14} aria-hidden="true" />
          )}
          <span>
            {liveState.live
              ? 'Live desktop'
              : liveState.name
                ? isDesktop
                  ? 'Wallpaper active'
                  : 'Preview download'
                : 'Desktop'}
          </span>
        </div>
        <p className="desktop-name">
          {liveState.live || liveState.name ? liveState.name : 'No wallpaper set yet'}
        </p>
        {liveState.live ? (
          <>
            <p className="desktop-hint">Keep the app open. You can minimize this window.</p>
            <button
              type="button"
              className="btn btn-danger-soft btn-sm desktop-stop"
              onClick={onStopLive}
              disabled={stoppingLive}
            >
              <Square size={11} fill="currentColor" aria-hidden="true" />
              {stoppingLive ? 'Stopping…' : 'Stop live'}
            </button>
          </>
        ) : (
          <p className="desktop-hint">
            {isDesktop
              ? liveState.name
                ? 'Still wallpaper is on your desktop.'
                : 'Pick a scene, then set it as your wallpaper.'
              : onChromebook
                ? 'Browser version. Apply downloads a PNG for Settings → Wallpaper → Custom.'
                : 'Browser preview. Desktop actions download a PNG.'}
          </p>
        )}
      </section>

      <button
        type="button"
        className="sidebar-account"
        onClick={() => onNavigate('settings')}
        aria-label={user ? `Account and settings: ${displayName}` : 'Account and settings'}
      >
        <span className="sidebar-account-avatar" aria-hidden="true">
          {user?.picture ? (
            <img src={user.picture} alt="" referrerPolicy="no-referrer" />
          ) : (
            (user ? displayName : '?').slice(0, 1).toUpperCase()
          )}
        </span>
        <span className="sidebar-account-copy">
          <strong>{user ? displayName : 'Not signed in'}</strong>
          <span>{user ? 'Signed in' : 'Sign in from Settings'}</span>
        </span>
      </button>

      <div className="sidebar-foot">
        <span className="foot-dot" aria-hidden="true" />
        <span>
          {info
            ? info.isDesktop
              ? `${platformLabel(info.platform)} · v${info.version}`
              : `${platformLabel(info.platform)} · web`
            : 'Starting…'}
        </span>
      </div>
    </aside>
  );
}
