import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Asset, Quality, Scene, Settings } from '../types';
import {
  loadAssets,
  loadRawScenes,
  loadSettings,
  removeAsset,
  removeScene,
  storeAsset,
  storeScene,
  storeSettings,
} from '../lib/db';
import { fileToAsset, importImageFromUrl } from '../lib/files';
import { resolveWallpaperEngineLink } from '../lib/wallpaperEngine';
import { cloneScene, sanitizeSceneList } from '../lib/scene';
import { MUSIC_TRACKS } from '../lib/music';
import { DEFAULT_THEME, normalizeTheme } from '../lib/theme';
import { useToast } from './ToastContext';

export interface LibraryValue {
  ready: boolean;
  assets: Asset[];
  scenes: Scene[];
  settings: Settings;
  assetUrls: Record<string, string>;
  addFiles: (files: File[]) => Promise<{ assets: Asset[]; errors: string[] }>;
  addAssetFromUrl: (url: string, options?: { name?: string }) => Promise<Asset>;
  importFromWallpaperEngine: (url: string) => Promise<Asset>;
  deleteAsset: (id: string) => Promise<void>;
  saveScene: (scene: Scene) => Promise<Scene>;
  deleteScene: (id: string) => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
}

const DEFAULT_SETTINGS: Settings = {
  mode: 'live',
  quality: 1440,
  musicEnabled: false,
  musicVolume: 0.4,
  musicTrack: 'calm-pad',
  startupSound: true,
  ...DEFAULT_THEME,
};
const LibraryContext = createContext<LibraryValue | null>(null);

export function useLibrary(): LibraryValue {
  const value = useContext(LibraryContext);
  if (!value) throw new Error('useLibrary must be used inside LibraryProvider');
  return value;
}

function describeStorageError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'Local storage is full. Delete an upload and try again.';
  }
  if (error instanceof Error) return error.message;
  return 'The change could not be saved.';
}

function sortScenes(scenes: Scene[]): Scene[] {
  return [...scenes].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const pushToast = useToast();
  const [ready, setReady] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [storedAssets, rawScenes, storedSettings] = await Promise.all([
          loadAssets(),
          loadRawScenes(),
          loadSettings(),
        ]);
        if (cancelled) return;
        setAssets(storedAssets);
        setScenes(sortScenes(sanitizeSceneList(rawScenes)));
        const quality: Quality =
          storedSettings.quality === 1080 ||
          storedSettings.quality === 1440 ||
          storedSettings.quality === 2160
            ? storedSettings.quality
            : DEFAULT_SETTINGS.quality;
        const mode = storedSettings.mode === 'still' ? 'still' : 'live';
        const musicVolume =
          typeof storedSettings.musicVolume === 'number' && Number.isFinite(storedSettings.musicVolume)
            ? Math.min(1, Math.max(0, storedSettings.musicVolume))
            : DEFAULT_SETTINGS.musicVolume;
        const musicTrack = MUSIC_TRACKS.some((track) => track.id === storedSettings.musicTrack)
          ? (storedSettings.musicTrack as Settings['musicTrack'])
          : DEFAULT_SETTINGS.musicTrack;
        setSettings({
          mode,
          quality,
          musicEnabled: storedSettings.musicEnabled === true,
          musicVolume,
          musicTrack,
          startupSound: storedSettings.startupSound !== false,
          ...normalizeTheme(storedSettings),
        });
      } catch (error) {
        console.error('Could not load the local library', error);
        pushToast({
          kind: 'error',
          title: 'Local library unavailable',
          detail: 'New uploads and scenes may not be saved in this browser session.',
        });
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pushToast]);

  const addFiles = useCallback(async (files: File[]) => {
    const added: Asset[] = [];
    const errors: string[] = [];
    for (const file of files) {
      try {
        const asset = await fileToAsset(file);
        await storeAsset(asset);
        added.push(asset);
      } catch (error) {
        const message = describeStorageError(error);
        errors.push(message.includes(file.name) ? message : `"${file.name}": ${message}`);
      }
    }
    if (added.length > 0) {
      setAssets((current) => [...added, ...current].sort((a, b) => b.createdAt - a.createdAt));
    }
    return { assets: added, errors };
  }, []);

  const storeImportedAsset = useCallback(async (asset: Asset) => {
    try {
      await storeAsset(asset);
    } catch (error) {
      throw new Error(describeStorageError(error));
    }
    setAssets((current) => [asset, ...current].sort((a, b) => b.createdAt - a.createdAt));
    return asset;
  }, []);

  const addAssetFromUrl = useCallback(
    async (url: string, options?: { name?: string }) => {
      const asset = await importImageFromUrl(url, { name: options?.name });
      return storeImportedAsset(asset);
    },
    [storeImportedAsset],
  );

  const importFromWallpaperEngine = useCallback(
    async (url: string) => {
      const link = await resolveWallpaperEngineLink(url);
      const asset = await importImageFromUrl(link.imageUrl, {
        name: link.title,
        source: 'wallpaper-engine',
      });
      return storeImportedAsset(asset);
    },
    [storeImportedAsset],
  );

  const deleteAsset = useCallback(async (id: string) => {
    await removeAsset(id);
    setAssets((current) => current.filter((asset) => asset.id !== id));
  }, []);

  const saveScene = useCallback(async (scene: Scene) => {
    const saved: Scene = { ...cloneScene(scene), updatedAt: Date.now() };
    await storeScene(saved);
    setScenes((current) => sortScenes([saved, ...current.filter((entry) => entry.id !== saved.id)]));
    return saved;
  }, []);

  const deleteScene = useCallback(async (id: string) => {
    await removeScene(id);
    setScenes((current) => current.filter((scene) => scene.id !== id));
  }, []);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    // Use a ref so quick changes in a row (for example theme then accent) build on each other.
    const next: Settings = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    try {
      await storeSettings(next);
    } catch (error) {
      console.error('Could not save settings', error);
    }
  }, []);

  const assetUrls = useMemo(() => {
    const map: Record<string, string> = {};
    for (const asset of assets) map[asset.id] = asset.dataUrl;
    return map;
  }, [assets]);

  const value = useMemo<LibraryValue>(
    () => ({
      ready,
      assets,
      scenes,
      settings,
      assetUrls,
      addFiles,
      addAssetFromUrl,
      importFromWallpaperEngine,
      deleteAsset,
      saveScene,
      deleteScene,
      updateSettings,
    }),
    [
      ready,
      assets,
      scenes,
      settings,
      assetUrls,
      addFiles,
      addAssetFromUrl,
      importFromWallpaperEngine,
      deleteAsset,
      saveScene,
      deleteScene,
      updateSettings,
    ],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}
