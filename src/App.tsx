import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { LoaderCircle } from 'lucide-react';
import type {
  AppInfo,
  Asset,
  CommunityItem,
  ExportOptions,
  Scene,
  UpdateState,
  WallpaperState,
} from './types';
import { PRESETS } from './data/presets';
import { bridge, isDesktopApp } from './lib/bridge';
import {
  QUALITY_SIZES,
  cloneScene,
  createBlankScene,
  createId,
  createSceneFromAsset,
  createSceneFromPreset,
  startTimeForScene,
} from './lib/scene';
import { sanitizeFileName } from './lib/files';
import { useLibrary } from './state/LibraryContext';
import { useToast, type ToastKind } from './state/ToastContext';
import { Sidebar, type Page } from './components/Sidebar';
import { Logo } from './components/Logo';
import { Intro, markIntroSeen, shouldShowIntro } from './components/Intro';
import { applyMusic } from './lib/music';
import { playStartupSound } from './lib/startupSound';
import { applyTheme, watchSystemTheme } from './lib/theme';
import { ExplorePage } from './pages/Explore';

// Explore loads at once. The other pages load the first time the user opens them.
const StudioPage = lazy(() =>
  import('./pages/Studio').then((module) => ({ default: module.StudioPage })),
);
const LibraryPage = lazy(() =>
  import('./pages/Library').then((module) => ({ default: module.LibraryPage })),
);
const CommunityPage = lazy(() =>
  import('./pages/Community').then((module) => ({ default: module.CommunityPage })),
);
const ErrorsPage = lazy(() =>
  import('./pages/Errors').then((module) => ({ default: module.ErrorsPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/Settings').then((module) => ({ default: module.SettingsPage })),
);
const OptimizerPage = lazy(() =>
  import('./pages/Optimizer').then((module) => ({ default: module.OptimizerPage })),
);
const AddonsPage = lazy(() =>
  import('./pages/Addons').then((module) => ({ default: module.AddonsPage })),
);

function PageLoading() {
  return (
    <div className="page-loading" role="status">
      <Logo size={34} />
      <span>
        <LoaderCircle size={14} className="spin" aria-hidden="true" />
        Opening…
      </span>
    </div>
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Try again.';
}

/** Compare the meaningful content of two scenes, ignoring save timestamps. */
function sceneContentKey(scene: Scene): string {
  return JSON.stringify({
    id: scene.id,
    name: scene.name,
    tagline: scene.tagline ?? null,
    category: scene.category,
    colors: scene.colors,
    style: scene.style,
    animated: scene.animated,
    angle: scene.angle,
    image: scene.image,
    effects: scene.effects,
    speed: scene.speed,
    vignette: scene.vignette,
    grain: scene.grain,
    seed: scene.seed,
    presetId: scene.presetId ?? null,
  });
}

const PAGES: Page[] = [
  'explore',
  'community',
  'studio',
  'library',
  'optimizer',
  'addons',
  'errors',
  'settings',
];

const SPARK_COLORS = ['var(--accent)', '#ffffff', '#ffd166', '#7fe7ff', '#ff8fc7', '#b6ff8a'];
const SPARKS = Array.from({ length: 22 }, (_, index) => {
  const angle = (Math.PI * 2 * index) / 22 + (index % 3) * 0.12;
  const distance = 150 + ((index * 37) % 150);
  return {
    dx: Math.round(Math.cos(angle) * distance),
    dy: Math.round(Math.sin(angle) * distance - 40),
    rot: (index * 67) % 360,
    delay: (index % 5) * 28,
    size: 5 + (index % 4) * 1.5,
    color: SPARK_COLORS[index % SPARK_COLORS.length],
  };
});

function pageFromHash(): Page {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0] as Page;
  return PAGES.includes(hash) ? hash : 'explore';
}

export function App() {
  const library = useLibrary();
  const pushToast = useToast();
  const { ready, assets, scenes, assetUrls, settings, saveScene } = library;

  const [page, setPage] = useState<Page>(pageFromHash);
  const [introOpen, setIntroOpen] = useState(() => shouldShowIntro());
  const [draft, setDraft] = useState<Scene | null>(null);
  const [baseline, setBaseline] = useState<Scene | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [draftKey, setDraftKey] = useState(0);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [wallpaperState, setWallpaperState] = useState<WallpaperState>({
    live: false,
    mode: 'still',
    name: '',
  });
  const [applyingKey, setApplyingKey] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [burst, setBurst] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [stoppingLive, setStoppingLive] = useState(false);
  const [update, setUpdate] = useState<UpdateState | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);

  const dirty = useMemo(
    () => Boolean(draft && baseline && sceneContentKey(draft) !== sceneContentKey(baseline)),
    [draft, baseline],
  );

  useEffect(() => {
    let active = true;
    const unsubscribe = bridge.onStateChange((state) => {
      if (active) setWallpaperState(state);
    });
    void Promise.all([bridge.getAppInfo(), bridge.getState()])
      .then(([appInfo, state]) => {
        if (!active) return;
        setInfo(appInfo);
        setWallpaperState(state);
      })
      .catch((error: unknown) => {
        console.error('Could not read desktop information', error);
        if (active) {
          setInfo({ version: '1.0.0', platform: 'unknown', arch: '', isDesktop: isDesktopApp });
        }
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Updates run in the background. The app shows at once; a ready update adds a Restart
  // button in the sidebar, and it also installs when Oninon quits.
  useEffect(() => {
    if (!isDesktopApp) return;
    let active = true;
    const unsubscribe = bridge.onUpdateState((state) => {
      if (active) setUpdate(state);
    });
    bridge
      .getUpdateState()
      .then((state) => {
        if (active && state) setUpdate(state);
      })
      .catch(() => {
        if (active) {
          setUpdate({
            status: 'error',
            currentVersion: '',
            latestVersion: null,
            progress: 0,
            message: "Can't read the update state. Restart Oninon and try again.",
          });
        }
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const retryUpdate = useCallback(() => {
    setUpdate((current) => ({
      status: 'checking',
      currentVersion: current?.currentVersion ?? '',
      latestVersion: null,
      progress: 0,
      message: '',
    }));
    void bridge
      .retryUpdate()
      .then((state) => {
        if (state) setUpdate(state);
      })
      .catch(() => {
        setUpdate({
          status: 'error',
          currentVersion: '',
          latestVersion: null,
          progress: 0,
          message: "Can't reach the update server. Check your internet connection, then press Retry.",
        });
      });
  }, []);

  const restartUpdate = useCallback(() => {
    void bridge
      .restartUpdate()
      .then((state) => {
        if (state) setUpdate(state);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    const wantedHash = page === 'explore' ? '' : `#${page}`;
    if (window.location.hash !== wantedHash) {
      window.history.replaceState(
        null,
        '',
        page === 'explore' ? window.location.pathname + window.location.search : `#${page}`,
      );
    }
  }, [page]);

  // Start-up sound: plays once per launch when the setting is on.
  useEffect(() => {
    if (!ready) return;
    playStartupSound(settings.startupSound);
  }, [ready, settings.startupSound]);

  // Background music follows the saved setting. It is off until the user turns it on.
  useEffect(() => {
    if (!ready) return;
    applyMusic(settings.musicEnabled, settings.musicVolume, settings.musicTrack);
  }, [ready, settings.musicEnabled, settings.musicVolume, settings.musicTrack]);

  // Theme customizer: dark/light/system, accent colour, background tint and motion.
  useEffect(() => {
    if (!ready) return;
    const choice = {
      theme: settings.theme,
      accent: settings.accent,
      tint: settings.tint,
      motion: settings.motion,
    };
    applyTheme(choice);
    return watchSystemTheme(choice);
  }, [ready, settings.theme, settings.accent, settings.tint, settings.motion]);

  const closeIntro = useCallback(() => {
    setIntroOpen(false);
    markIntroSeen();
  }, []);

  // Scroll-linked motion: a thin progress bar plus a --scroll-y value for page parallax.
  useEffect(() => {
    const element = mainRef.current;
    if (!element) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = element.scrollHeight - element.clientHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, element.scrollTop / max)) : 0;
      element.style.setProperty('--scroll-y', String(Math.round(element.scrollTop)));
      element.style.setProperty('--scroll-progress', progress.toFixed(4));
      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      element.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ready]);

  const startDraft = useCallback((scene: Scene, saved: string | null) => {
    setDraft(scene);
    setBaseline(cloneScene(scene));
    setSavedId(saved);
    setDraftKey((current) => current + 1);
    setPage('studio');
  }, []);

  const openPreset = useCallback(
    (preset: Scene) => startDraft(createSceneFromPreset(preset), null),
    [startDraft],
  );

  const openCommunityScene = useCallback(
    (scene: Scene) => startDraft({ ...cloneScene(scene), id: createId('scene') }, null),
    [startDraft],
  );

  const openBlank = useCallback(() => startDraft(createBlankScene(), null), [startDraft]);

  const openSavedScene = useCallback(
    (scene: Scene) => startDraft(cloneScene(scene), scene.id),
    [startDraft],
  );

  const openAssetInStudio = useCallback(
    (asset: Asset) => startDraft(createSceneFromAsset(asset), null),
    [startDraft],
  );

  const navigate = useCallback(
    (next: Page) => {
      if (next === 'studio' && !draft) {
        openPreset(PRESETS[0]);
        return;
      }
      setPage(next);
    },
    [draft, openPreset],
  );

  const handleOpenStudio = useCallback(() => {
    if (!draft) {
      openPreset(PRESETS[0]);
      return;
    }
    setPage('studio');
  }, [draft, openPreset]);

  const updateDraft = useCallback((updater: (scene: Scene) => Scene) => {
    setDraft((current) => (current ? updater(current) : current));
  }, []);

  const handleSave = useCallback(async () => {
    if (!draft) return;
    const candidate: Scene = { ...draft, name: draft.name.trim() || 'Untitled scene' };
    try {
      const saved = await saveScene(candidate);
      setDraft(saved);
      setBaseline(cloneScene(saved));
      setSavedId(saved.id);
      pushToast({
        kind: 'success',
        title: savedId ? 'Scene saved' : 'Saved to your library',
        detail: `"${saved.name}" is ready in Library.`,
      });
    } catch (error) {
      pushToast({ kind: 'error', title: 'Could not save scene', detail: errorMessage(error) });
    }
  }, [draft, pushToast, saveScene, savedId]);

  const handleReset = useCallback(() => {
    if (baseline) setDraft(cloneScene(baseline));
  }, [baseline]);

  const sceneAssetMap = useCallback(
    (scene: Scene): Record<string, string> => {
      const id = scene.image?.assetId;
      if (!id) return {};
      const url = assetUrls[id];
      return url ? { [id]: url } : {};
    },
    [assetUrls],
  );

  const applySceneInternal = useCallback(
    async (scene: Scene, key: string, timeSeconds?: number) => {
      setApplyingKey(key);
      try {
        const mode = settings.mode;
        const [width, height] =
          mode === 'live' ? [1920, 1080] : QUALITY_SIZES[settings.quality];
        // The scene renderer loads on demand, so Explore can paint before it is ready.
        const { renderSceneToDataURL } = await import('./lib/renderStill');
        const pngDataUrl = await renderSceneToDataURL(
          scene,
          assetUrls,
          width,
          height,
          timeSeconds,
        );
        const name = scene.name.trim() || 'Untitled wallpaper';
        const result = await bridge.applyWallpaper({
          mode,
          pngDataUrl,
          scene: mode === 'live' ? scene : undefined,
          assets: mode === 'live' ? sceneAssetMap(scene) : undefined,
          name,
        });
        const nextState = await bridge.getState().catch(() => null);
        if (nextState) setWallpaperState(nextState);

        if (result.ok) {
          if (settings.motion !== 'reduced') setBurst((count) => count + 1);
          const liveOn = result.mode === 'live';
          const savedFile = result.method === 'browser-download' || result.method === 'chromeos-png';
          let title = liveOn ? 'Live desktop is on' : 'Wallpaper set';
          if (!liveOn && (!isDesktopApp || result.method === 'browser-download')) {
            title = 'Wallpaper downloaded';
          } else if (!liveOn && result.method === 'chromeos-png') {
            title = 'Wallpaper saved';
          } else if (!liveOn && result.fallback && isDesktopApp) {
            title = 'Still wallpaper set';
          }
          const kind: ToastKind = result.fallback || result.warning || savedFile ? 'info' : 'success';
          pushToast({ kind, title, detail: result.message });
        } else {
          pushToast({
            kind: 'error',
            title: 'Wallpaper not set',
            detail: result.message || 'The system did not accept the wallpaper.',
          });
        }
      } catch (error) {
        pushToast({ kind: 'error', title: 'Wallpaper not set', detail: errorMessage(error) });
      } finally {
        setApplyingKey((current) => (current === key ? null : current));
      }
    },
    [assetUrls, pushToast, sceneAssetMap, settings.mode, settings.motion, settings.quality],
  );

  const handleApplyPreset = useCallback(
    (preset: Scene) => {
      void applySceneInternal(preset, `preset:${preset.id}`, startTimeForScene(preset));
    },
    [applySceneInternal],
  );

  const handleApplySavedScene = useCallback(
    (scene: Scene) => {
      void applySceneInternal(scene, `scene:${scene.id}`);
    },
    [applySceneInternal],
  );

  const handleApplyStudio = useCallback(
    (timeSeconds: number) => {
      if (!draft) return;
      void applySceneInternal(draft, 'studio', timeSeconds);
    },
    [applySceneInternal, draft],
  );

  const handleApplyAsset = useCallback(
    async (asset: Asset) => {
      const key = `asset:${asset.id}`;
      setApplyingKey(key);
      try {
        const [width, height] = QUALITY_SIZES[settings.quality];
        const { renderImageToDataURL } = await import('./lib/renderStill');
        const pngDataUrl = await renderImageToDataURL(asset.dataUrl, width, height);
        const name = asset.name.replace(/\.[a-z0-9]{1,8}$/i, '').trim() || 'Uploaded image';
        const result = await bridge.applyWallpaper({ mode: 'still', pngDataUrl, name });
        const nextState = await bridge.getState().catch(() => null);
        if (nextState) setWallpaperState(nextState);
        if (result.ok) {
          if (settings.motion !== 'reduced') setBurst((count) => count + 1);
          const downloaded = !isDesktopApp || result.method === 'browser-download';
          const savedForChromebook = result.method === 'chromeos-png';
          pushToast({
            kind: downloaded || savedForChromebook ? 'info' : 'success',
            title: downloaded
              ? 'Wallpaper downloaded'
              : savedForChromebook
                ? 'Wallpaper saved'
                : 'Still wallpaper set',
            detail: result.message,
          });
        } else {
          pushToast({
            kind: 'error',
            title: 'Wallpaper not set',
            detail: result.message || 'The system did not accept the wallpaper.',
          });
        }
      } catch (error) {
        pushToast({ kind: 'error', title: 'Wallpaper not set', detail: errorMessage(error) });
      } finally {
        setApplyingKey((current) => (current === key ? null : current));
      }
    },
    [pushToast, settings.motion, settings.quality],
  );

  const handleExport = useCallback(
    async (timeSeconds: number, options?: ExportOptions): Promise<boolean> => {
      if (!draft || exporting) return false;
      const format = options?.format ?? 'png';
      const size = options?.size ?? settings.quality;
      const quality = options?.quality ?? 0.92;
      setExporting(true);
      try {
        const [width, height] = QUALITY_SIZES[size];
        const { renderSceneToExport } = await import('./lib/renderStill');
        const rendered = await renderSceneToExport(
          draft,
          assetUrls,
          width,
          height,
          timeSeconds,
          format,
          quality,
        );
        const fileName = `${sanitizeFileName(draft.name.trim() || 'wallpaper')}.${rendered.extension}`;
        const result = await bridge.exportImage({
          pngDataUrl: rendered.dataUrl,
          suggestedName: fileName,
        });
        if (result.ok) {
          const savedFormat =
            rendered.format === 'jpeg' ? 'JPG' : rendered.format === 'webp' ? 'WebP' : 'PNG';
          pushToast({
            kind: 'success',
            title: `${savedFormat} exported`,
            detail: result.path ? `Saved to ${result.path}` : result.message ?? 'Your image is ready.',
          });
          if (settings.motion !== 'reduced') setBurst((count) => count + 1);
          return true;
        }
        if (!result.canceled) {
          pushToast({
            kind: 'error',
            title: 'Export failed',
            detail: result.message ?? 'The image could not be saved.',
          });
        }
        return false;
      } catch (error) {
        pushToast({ kind: 'error', title: 'Export failed', detail: errorMessage(error) });
        return false;
      } finally {
        setExporting(false);
      }
    },
    [assetUrls, draft, exporting, pushToast, settings.mode, settings.motion, settings.quality],
  );

  const downloadSceneInternal = useCallback(
    async (scene: Scene, key: string, timeSeconds?: number) => {
      setDownloadingKey(key);
      try {
        const [width, height] = QUALITY_SIZES[settings.quality];
        const { renderSceneToExport } = await import('./lib/renderStill');
        const rendered = await renderSceneToExport(
          scene,
          assetUrls,
          width,
          height,
          timeSeconds,
          'png',
          1,
        );
        const fileName = `${sanitizeFileName(scene.name.trim() || 'wallpaper')}.${rendered.extension}`;
        const result = await bridge.exportImage({
          pngDataUrl: rendered.dataUrl,
          suggestedName: fileName,
        });
        if (result.ok) {
          pushToast({
            kind: 'success',
            title: 'PNG saved',
            detail: result.path ? `Saved to ${result.path}` : result.message ?? 'Your PNG is ready.',
          });
        } else if (!result.canceled) {
          pushToast({
            kind: 'error',
            title: 'Download failed',
            detail: result.message ?? 'The image could not be saved.',
          });
        }
      } catch (error) {
        pushToast({ kind: 'error', title: 'Download failed', detail: errorMessage(error) });
      } finally {
        setDownloadingKey((current) => (current === key ? null : current));
      }
    },
    [assetUrls, pushToast, settings.quality],
  );

  const handleDownloadPreset = useCallback(
    (preset: Scene) => {
      void downloadSceneInternal(preset, `download:preset:${preset.id}`, startTimeForScene(preset));
    },
    [downloadSceneInternal],
  );

  const handleDownloadSavedScene = useCallback(
    (scene: Scene) => {
      void downloadSceneInternal(scene, `download:scene:${scene.id}`);
    },
    [downloadSceneInternal],
  );

  const handleDownloadCommunityScene = useCallback(
    (item: CommunityItem) => {
      void downloadSceneInternal(
        item.scene,
        `download:community:${item.id}`,
        startTimeForScene(item.scene),
      );
    },
    [downloadSceneInternal],
  );

  const handleDownloadAsset = useCallback(
    async (asset: Asset) => {
      const key = `download:asset:${asset.id}`;
      setDownloadingKey(key);
      try {
        const [width, height] = QUALITY_SIZES[settings.quality];
        const { renderImageToExport } = await import('./lib/renderStill');
        const rendered = await renderImageToExport(asset.dataUrl, width, height, 'png', 1);
        const name = asset.name.replace(/\.[a-z0-9]{1,8}$/i, '').trim() || 'wallpaper';
        const fileName = `${sanitizeFileName(name)}.${rendered.extension}`;
        const result = await bridge.exportImage({
          pngDataUrl: rendered.dataUrl,
          suggestedName: fileName,
        });
        if (result.ok) {
          pushToast({
            kind: 'success',
            title: 'PNG saved',
            detail: result.path ? `Saved to ${result.path}` : result.message ?? 'Your PNG is ready.',
          });
        } else if (!result.canceled) {
          pushToast({
            kind: 'error',
            title: 'Download failed',
            detail: result.message ?? 'The image could not be saved.',
          });
        }
      } catch (error) {
        pushToast({ kind: 'error', title: 'Download failed', detail: errorMessage(error) });
      } finally {
        setDownloadingKey((current) => (current === key ? null : current));
      }
    },
    [pushToast, settings.quality],
  );

  const handleStopLive = useCallback(async () => {
    setStoppingLive(true);
    try {
      const result = await bridge.stopLive();
      if (result.state) setWallpaperState(result.state);
      else {
        const state = await bridge.getState().catch(() => null);
        if (state) setWallpaperState(state);
      }
      if (result.ok) {
        pushToast({
          kind: 'info',
          title: 'Live desktop stopped',
          detail: 'Your desktop now shows the still version of this wallpaper.',
        });
      } else {
        pushToast({
          kind: 'error',
          title: 'Could not stop live desktop',
          detail: result.message ?? 'Try again.',
        });
      }
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Could not stop live desktop',
        detail: errorMessage(error),
      });
    } finally {
      setStoppingLive(false);
    }
  }, [pushToast]);

  // The first screen (Explore) shows before the local library finishes loading. Pages that
  // read saved scenes, uploads or settings wait for it.
  const pageNeedsLibrary = page === 'studio' || page === 'library' || page === 'settings';

  return (
    <div className="app-shell">
      <Sidebar
        page={page}
        onNavigate={navigate}
        info={info}
        liveState={wallpaperState}
        stoppingLive={stoppingLive}
        onStopLive={() => void handleStopLive()}
        sceneCount={scenes.length}
        assetCount={assets.length}
        update={update}
        onRestartUpdate={restartUpdate}
        onRetryUpdate={retryUpdate}
      />
      <main className="main-scroll" ref={mainRef}>
        <div className="scroll-progress" ref={progressRef} aria-hidden="true" />
        <Suspense fallback={<PageLoading />}>
          <div className="page-swap" key={page}>
            {pageNeedsLibrary && !ready ? (
              <PageLoading />
            ) : (
              <>
                {page === 'explore' ? (
                  <ExplorePage
                    applyingKey={applyingKey}
                    downloadingKey={downloadingKey}
                    hasLibraryItems={scenes.length + assets.length > 0}
                    onOpenStudio={handleOpenStudio}
                    onCreateBlank={openBlank}
                    onCustomizePreset={openPreset}
                    onApplyPreset={handleApplyPreset}
                    onDownloadPreset={handleDownloadPreset}
                    onOpenLibrary={() => setPage('library')}
                    onOpenCommunityScene={openCommunityScene}
                  />
                ) : null}
                {page === 'studio' && draft ? (
                  <StudioPage
                    draft={draft}
                    baseline={baseline}
                    savedId={savedId}
                    dirty={dirty}
                    draftKey={draftKey}
                    applying={applyingKey === 'studio'}
                    exporting={exporting}
                    onUpdate={updateDraft}
                    onReset={handleReset}
                    onSave={() => void handleSave()}
                    onApply={handleApplyStudio}
                    onExport={handleExport}
                  />
                ) : null}
                {page === 'library' ? (
                  <LibraryPage
                    applyingKey={applyingKey}
                    downloadingKey={downloadingKey}
                    onCreateBlank={openBlank}
                    onOpenScene={openSavedScene}
                    onUseAsset={openAssetInStudio}
                    onApplyScene={handleApplySavedScene}
                    onApplyAsset={(asset) => void handleApplyAsset(asset)}
                    onDownloadScene={handleDownloadSavedScene}
                    onDownloadAsset={(asset) => void handleDownloadAsset(asset)}
                  />
                ) : null}
                {page === 'community' ? (
                  <CommunityPage
                    onOpenScene={openCommunityScene}
                    onDownloadScene={handleDownloadCommunityScene}
                    downloadingKey={downloadingKey}
                  />
                ) : null}
                {page === 'optimizer' ? <OptimizerPage info={info} /> : null}
                {page === 'addons' ? <AddonsPage info={info} /> : null}
                {page === 'errors' ? <ErrorsPage info={info} currentPage={page} /> : null}
                {page === 'settings' ? (
                  <SettingsPage
                    info={info}
                    onShowIntro={() => setIntroOpen(true)}
                    onOpenErrors={() => setPage('errors')}
                  />
                ) : null}
              </>
            )}
          </div>
        </Suspense>
      </main>
      <Intro open={introOpen} onClose={closeIntro} />
      {burst > 0 && settings.motion !== 'reduced' ? (
        <div className="sparkle-burst" key={burst} aria-hidden="true">
          {SPARKS.map((spark, index) => (
            <span
              key={index}
              style={
                {
                  '--dx': `${spark.dx}px`,
                  '--dy': `${spark.dy}px`,
                  '--rot': `${spark.rot}deg`,
                  '--delay': `${spark.delay}ms`,
                  '--size': `${spark.size}px`,
                  '--spark-color': spark.color,
                } as CSSProperties
              }
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

