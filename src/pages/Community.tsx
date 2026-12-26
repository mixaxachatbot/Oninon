import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Heart, LoaderCircle, RefreshCw, SlidersHorizontal, Users } from 'lucide-react';
import type { CommunityItem, Scene } from '../types';
import { SCENE_STYLE_LABELS } from '../types';
import { apiOrigin, fetchCommunity, likeCommunityScene, signInUrl } from '../lib/api';
import { isDesktopApp } from '../lib/bridge';
import { SceneCanvas } from '../components/SceneCanvas';
import { Reveal } from '../components/Reveal';
import { useAccount } from '../state/AccountContext';
import { useToast } from '../state/ToastContext';

interface CommunityPageProps {
  onOpenScene: (scene: Scene) => void;
  onDownloadScene: (item: CommunityItem) => void;
  downloadingKey: string | null;
}

type KindFilter = 'all' | 'live' | 'still';
const LIKED_KEY = 'oninon:community-likes';

function readLiked(): Set<string> {
  try {
    const raw = localStorage.getItem(LIKED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeLiked(liked: Set<string>): void {
  try {
    localStorage.setItem(LIKED_KEY, JSON.stringify([...liked]));
  } catch {
    // Ignore storage limits.
  }
}

export function CommunityPage({
  onOpenScene,
  onDownloadScene,
  downloadingKey,
}: CommunityPageProps) {
  const pushToast = useToast();
  const { user, available, displayName, signIn } = useAccount();
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState('');
  const [items, setItems] = useState<CommunityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [liked, setLiked] = useState<Set<string>>(() => readLiked());
  const [liking, setLiking] = useState<Set<string>>(() => new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await fetchCommunity());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The community could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () =>
      items.filter((item) => {
        if (kind === 'live') return item.scene.animated !== false;
        if (kind === 'still') return item.scene.animated === false;
        return true;
      }),
    [items, kind],
  );

  const handleLike = async (item: CommunityItem) => {
    if (liked.has(item.id) || liking.has(item.id)) return;
    const nextLiked = new Set(liked).add(item.id);
    setLiked(nextLiked);
    writeLiked(nextLiked);
    setLiking((current) => new Set(current).add(item.id));
    setItems((current) =>
      current.map((entry) => (entry.id === item.id ? { ...entry, likes: entry.likes + 1 } : entry)),
    );
    try {
      await likeCommunityScene(item.id);
    } catch (reason) {
      setLiked((current) => {
        const reverted = new Set(current);
        reverted.delete(item.id);
        writeLiked(reverted);
        return reverted;
      });
      setItems((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, likes: Math.max(0, entry.likes - 1) } : entry,
        ),
      );
      pushToast({
        kind: 'error',
        title: 'Like was not saved',
        detail: reason instanceof Error ? reason.message : 'Try again in a moment.',
      });
    } finally {
      setLiking((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleSignIn = async () => {
    if (signingIn) return;
    setSigningIn(true);
    setSignInError('');
    try {
      const result = await signIn();
      if (!result.ok) setSignInError(result.message || 'Sign-in did not finish. Try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const liveCount = items.filter((item) => item.scene.animated !== false).length;

  return (
    <div className="page community-page">
      <header className="page-head">
        <div className="head-copy">
          <span className="eyebrow">
            <Users size={13} aria-hidden="true" />
            COMMUNITY
          </span>
          <h1>Shared wallpapers</h1>
          <p className="head-sub">
            Scenes other Oninon users shared. Open one in the Studio to make it yours, or give it a
            like. Share your own from the Studio with the Share button.
          </p>
        </div>
        <div className="head-actions">
          {user ? (
            <span className="community-account-chip">
              <span className="status-dot" aria-hidden="true" />
              Signed in as {displayName}
            </span>
          ) : available ? (
            isDesktopApp ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSignIn()}
                disabled={signingIn}
              >
                {signingIn ? 'Waiting for your browser…' : 'Sign in to share'}
              </button>
            ) : (
              <a className="btn btn-primary" href={signInUrl('/#community')}>
                Sign in to share
              </a>
            )
          ) : (
            <a
              className="btn btn-secondary"
              href={`${apiOrigin}/#community`}
              target="_blank"
              rel="noreferrer"
            >
              Sign in on the web app
            </a>
          )}
        </div>
      </header>

      {signInError ? (
        <div className="community-hint" role="alert">
          {signInError}
        </div>
      ) : null}

      <div className="community-hint">
        <strong>How sharing works:</strong> open a scene in the Studio and press Share. You need an
        Oninon account (sign in with Google, GitHub or Apple). Uploaded pictures are never shared;
        only the colours, style, effects and name. Oninon admins can also post a scene to the main
        page.
      </div>

      <div className="section-heading community-toolbar">
        <h2>{visible.length === items.length ? `${items.length} shared scenes` : `${visible.length} of ${items.length} scenes`}</h2>
        <div className="toolbar-right">
          <span className="community-count">
            {items.length} shared · {liveCount} animated · {items.length - liveCount} still
          </span>
          <div className="kind-switch" role="group" aria-label="Filter shared scenes">
            <button
              type="button"
              className={kind === 'all' ? 'is-active' : ''}
              aria-pressed={kind === 'all'}
              onClick={() => setKind('all')}
            >
              All
            </button>
            <button
              type="button"
              className={kind === 'live' ? 'is-active' : ''}
              aria-pressed={kind === 'live'}
              onClick={() => setKind('live')}
            >
              Animated
            </button>
            <button
              type="button"
              className={kind === 'still' ? 'is-active' : ''}
              aria-pressed={kind === 'still'}
              onClick={() => setKind('still')}
            >
              Still
            </button>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="community-state">
          <LoaderCircle size={22} className="spin" aria-hidden="true" />
          <p>Loading shared scenes…</p>
        </div>
      ) : error && items.length === 0 ? (
        <div className="community-state" role="alert">
          <h3>The community could not be reached</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-primary" onClick={() => void load()}>
            <RefreshCw size={15} aria-hidden="true" />
            Try again
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="community-state">
          <h3>No shared scenes here yet</h3>
          <p>{items.length === 0 ? 'Be the first: open a scene in the Studio and press Share.' : 'Try another filter.'}</p>
        </div>
      ) : (
        <div className="community-grid">
          {visible.map((item, position) => {
            const isLiked = liked.has(item.id);
            const animated = item.scene.animated !== false;
            return (
              <Reveal key={item.id} delay={(position % 3) * 50}>
                <article className="community-card">
                  <div className="community-preview">
                    <SceneCanvas
                      scene={item.scene}
                      playing={animated}
                      fps={24}
                      renderWidth={640}
                      aspect={16 / 9}
                      ariaLabel={`${item.name} preview`}
                    />
                    <span className={`card-badge${animated ? '' : ' card-badge-still'}`}>
                      {animated ? <span className="badge-dot" aria-hidden="true" /> : null}
                      {animated ? 'ANIMATED' : 'STILL'}
                    </span>
                  </div>
                  <div className="community-body">
                    <div className="community-meta">
                      <span>{SCENE_STYLE_LABELS[item.scene.style] ?? 'Gradient'}</span>
                      <span>{item.featured ? 'Main page' : item.category}</span>
                    </div>
                    <h3>{item.name}</h3>
                    <p className="community-tagline">{item.tagline || 'Shared by an Oninon user.'}</p>
                    <div className="community-foot">
                      <span className="community-author">
                        {item.authorPicture ? (
                          <img
                            src={item.authorPicture}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="community-avatar"
                          />
                        ) : (
                          <span className="community-avatar community-avatar-fallback" aria-hidden="true">
                            {item.author.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span>{item.author}</span>
                      </span>
                      <div className="community-actions">
                        <button
                          type="button"
                          className={`like-btn${isLiked ? ' is-liked' : ''}`}
                          onClick={() => void handleLike(item)}
                          aria-pressed={isLiked}
                          aria-label={`${isLiked ? 'Liked' : 'Like'} ${item.name}`}
                          disabled={liking.has(item.id)}
                        >
                          <Heart size={14} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
                          {item.likes}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm community-download"
                          onClick={() => onDownloadScene(item)}
                          disabled={downloadingKey === `download:community:${item.id}`}
                          aria-label={`Download ${item.name} as PNG`}
                        >
                          {downloadingKey === `download:community:${item.id}` ? (
                            <LoaderCircle size={14} className="spin" aria-hidden="true" />
                          ) : (
                            <Download size={14} aria-hidden="true" />
                          )}
                          {downloadingKey === `download:community:${item.id}` ? 'Saving…' : 'Download PNG'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onOpenScene(item.scene)}
                        >
                          <SlidersHorizontal size={14} aria-hidden="true" />
                          Open in Studio
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
