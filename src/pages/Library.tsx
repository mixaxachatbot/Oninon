import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { CloudUpload, Images, Layers, Link2, LoaderCircle, MonitorPlay, Plus, UploadCloud } from 'lucide-react';
import type { Asset, Scene } from '../types';
import { AssetCard, SceneLibraryCard } from '../components/LibraryCards';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useLibrary } from '../state/LibraryContext';
import { useToast } from '../state/ToastContext';
import { MAX_UPLOAD_BYTES, SUPPORTED_FORMATS_LABEL } from '../lib/files';

type DeleteTarget = { kind: 'scene'; scene: Scene } | { kind: 'asset'; asset: Asset };

interface LibraryPageProps {
  applyingKey: string | null;
  downloadingKey: string | null;
  onCreateBlank: () => void;
  onOpenScene: (scene: Scene) => void;
  onUseAsset: (asset: Asset) => void;
  onApplyScene: (scene: Scene) => void;
  onApplyAsset: (asset: Asset) => void;
  onDownloadScene: (scene: Scene) => void;
  onDownloadAsset: (asset: Asset) => void;
}

const ACCEPT_TYPES =
  '.png,.jpg,.jpeg,.webp,.avif,.bmp,.gif,image/png,image/jpeg,image/webp,image/avif,image/bmp,image/gif';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function LibraryPage({
  applyingKey,
  downloadingKey,
  onCreateBlank,
  onOpenScene,
  onUseAsset,
  onApplyScene,
  onApplyAsset,
  onDownloadScene,
  onDownloadAsset,
}: LibraryPageProps) {
  const {
    assets,
    scenes,
    assetUrls,
    addFiles,
    addAssetFromUrl,
    importFromWallpaperEngine,
    deleteScene,
    deleteAsset,
  } = useLibrary();
  const pushToast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState<'library' | 'wallpaper-engine'>('library');
  const [urlInput, setUrlInput] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [weUrl, setWeUrl] = useState('');
  const [importingWe, setImportingWe] = useState(false);
  const weAssets = assets.filter((asset) => asset.source === 'wallpaper-engine');

  const openPicker = () => {
    if (!uploading) inputRef.current?.click();
  };

  const handleFiles = async (files: File[]) => {
    if (files.length === 0 || uploading) return;
    setUploading(true);
    try {
      const result = await addFiles(files);
      if (result.assets.length > 0) {
        pushToast({
          kind: 'success',
          title: `${result.assets.length} ${result.assets.length === 1 ? 'image' : 'images'} added`,
          detail:
            result.assets.length === 1
              ? `"${result.assets[0].name}" is ready to use.`
              : 'Your new images are in Uploaded images below.',
        });
      }
      if (result.errors.length > 0) {
        const detail = `${result.errors.slice(0, 3).join(' ')}${
          result.errors.length > 3 ? ` + ${result.errors.length - 3} more.` : ''
        }`;
        pushToast({
          kind: 'error',
          title:
            result.errors.length === 1
              ? 'One image was skipped'
              : `${result.errors.length} images were skipped`,
          detail,
        });
      }
    } catch (error) {
      pushToast({ kind: 'error', title: 'Upload failed', detail: errorText(error) });
    } finally {
      setUploading(false);
    }
  };

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    void handleFiles(files);
  };

  const onDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!uploading) setDragActive(true);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    if (!uploading) setDragActive(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragActive(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (uploading) return;
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    void handleFiles(files);
  };

  const handleUrlImport = async () => {
    const value = urlInput.trim();
    if (!value || importingUrl) return;
    setImportingUrl(true);
    try {
      const asset = await addAssetFromUrl(value);
      setUrlInput('');
      pushToast({
        kind: 'success',
        title: 'Picture imported',
        detail: `"${asset.name}" is ready in Uploaded images.`,
      });
    } catch (error) {
      pushToast({ kind: 'error', title: 'Import failed', detail: errorText(error) });
    } finally {
      setImportingUrl(false);
    }
  };

  const handleWeImport = async () => {
    const value = weUrl.trim();
    if (!value || importingWe) return;
    setImportingWe(true);
    try {
      const asset = await importFromWallpaperEngine(value);
      setWeUrl('');
      pushToast({
        kind: 'success',
        title: 'Wallpaper Engine import done',
        detail: `"${asset.name}" is ready in the Wallpaper Engine tab.`,
      });
    } catch (error) {
      pushToast({ kind: 'error', title: 'Wallpaper Engine import failed', detail: errorText(error) });
    } finally {
      setImportingWe(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'scene') {
        await deleteScene(deleteTarget.scene.id);
        pushToast({
          kind: 'success',
          title: 'Scene deleted',
          detail: `"${deleteTarget.scene.name}" was removed from your library.`,
        });
      } else {
        await deleteAsset(deleteTarget.asset.id);
        pushToast({
          kind: 'success',
          title: 'Upload deleted',
          detail: `"${deleteTarget.asset.name}" was removed.`,
        });
      }
      setDeleteTarget(null);
    } catch (error) {
      pushToast({ kind: 'error', title: 'Could not delete', detail: errorText(error) });
    } finally {
      setDeleting(false);
    }
  };

  const usedByCount =
    deleteTarget?.kind === 'asset'
      ? scenes.filter((scene) => scene.image?.assetId === deleteTarget.asset.id).length
      : 0;

  const dialogTitle =
    deleteTarget?.kind === 'scene' ? 'Delete this scene?' : 'Delete this upload?';
  const dialogDetail =
    deleteTarget?.kind === 'scene'
      ? `"${deleteTarget.scene.name}" will be removed from your library. This cannot be undone.`
      : deleteTarget?.kind === 'asset'
        ? `"${deleteTarget.asset.name}" will be removed from your uploads.${
            usedByCount > 0
              ? ` It is used by ${usedByCount} saved ${usedByCount === 1 ? 'scene' : 'scenes'}; ${
                  usedByCount === 1 ? 'that scene' : 'those scenes'
                } will fall back to the gradient backdrop.`
              : ''
          } This cannot be undone.`
        : '';

  return (
    <div className="page library-page">
      <header className="page-head">
        <div className="head-copy">
          <span className="eyebrow">
            <Images size={13} aria-hidden="true" />
            COLLECTION
          </span>
          <h1>Your library</h1>
          <p className="head-sub">
            Saved scenes and uploaded images live here. Use them in the Studio or set them
            straight from this page.
          </p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-secondary" onClick={onCreateBlank}>
            <Plus size={16} aria-hidden="true" />
            New scene
          </button>
          <button type="button" className="btn btn-primary" onClick={openPicker} disabled={uploading}>
            {uploading ? (
              <LoaderCircle size={16} className="spin" aria-hidden="true" />
            ) : (
              <UploadCloud size={16} aria-hidden="true" />
            )}
            Upload images
          </button>
        </div>
      </header>

      <div className="lib-tabs" role="tablist" aria-label="Library views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'library'}
          className={`lib-tab${tab === 'library' ? ' is-active' : ''}`}
          onClick={() => setTab('library')}
        >
          <Images size={15} aria-hidden="true" />
          My wallpapers
          <span className="count-pill">{assets.length + scenes.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'wallpaper-engine'}
          className={`lib-tab${tab === 'wallpaper-engine' ? ' is-active' : ''}`}
          onClick={() => setTab('wallpaper-engine')}
        >
          <MonitorPlay size={15} aria-hidden="true" />
          From Wallpaper Engine
          <span className="count-pill">{weAssets.length}</span>
        </button>
      </div>

      {tab === 'library' ? (
        <>
      <div
        className={`dropzone${dragActive ? ' is-drag' : ''}${uploading ? ' is-busy' : ''}`}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={openPicker}
        role="group"
        aria-label="Upload images"
      >
        <span className="dropzone-icon" aria-hidden="true">
          {uploading ? (
            <LoaderCircle size={26} className="spin" />
          ) : (
            <CloudUpload size={28} />
          )}
        </span>
        <div className="dropzone-copy">
          <strong>{uploading ? 'Adding your images…' : dragActive ? 'Drop to upload' : 'Drop images here to upload'}</strong>
          <span>
            or click to browse · {SUPPORTED_FORMATS_LABEL} · up to {Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB each
          </span>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={(event) => {
            event.stopPropagation();
            openPicker();
          }}
          disabled={uploading}
        >
          <UploadCloud size={16} aria-hidden="true" />
          Choose images
        </button>
        <input
          ref={inputRef}
          type="file"
          className="visually-hidden"
          accept={ACCEPT_TYPES}
          multiple
          onChange={onInputChange}
          tabIndex={-1}
          aria-hidden="true"
        />
      </div>

      <form
        className="url-import"
        onSubmit={(event) => {
          event.preventDefault();
          void handleUrlImport();
        }}
      >
        <span className="url-import-icon" aria-hidden="true">
          <Link2 size={18} />
        </span>
        <div className="url-import-copy">
          <label htmlFor="library-url">Import from a URL</label>
          <span>Paste a public link to a PNG, JPG, WebP, AVIF, BMP or GIF picture.</span>
        </div>
        <input
          id="library-url"
          type="url"
          inputMode="url"
          placeholder="https://example.com/wallpaper.png"
          value={urlInput}
          onChange={(event) => setUrlInput(event.target.value)}
          disabled={importingUrl}
          spellCheck={false}
        />
        <button
          type="submit"
          className="btn btn-secondary"
          disabled={importingUrl || !urlInput.trim()}
        >
          {importingUrl ? (
            <LoaderCircle size={15} className="spin" aria-hidden="true" />
          ) : (
            <Link2 size={15} aria-hidden="true" />
          )}
          {importingUrl ? 'Importing…' : 'Import'}
        </button>
      </form>

      <section className="lib-section" aria-labelledby="saved-scenes-heading">
        <div className="section-heading">
          <h2 id="saved-scenes-heading">Saved scenes</h2>
          <span className="count-pill">{scenes.length}</span>
        </div>
        {scenes.length > 0 ? (
          <div className="library-grid">
            {scenes.map((scene) => (
              <SceneLibraryCard
                key={scene.id}
                scene={scene}
                assetUrls={assetUrls}
                applying={applyingKey === `scene:${scene.id}`}
                downloading={downloadingKey === `download:scene:${scene.id}`}
                onOpen={onOpenScene}
                onApply={onApplyScene}
                onDownload={onDownloadScene}
                onDelete={(entry) => setDeleteTarget({ kind: 'scene', scene: entry })}
              />
            ))}
          </div>
        ) : (
          <div className="empty-panel">
            <span className="empty-icon" aria-hidden="true">
              <Layers size={22} />
            </span>
            <div>
              <h3>No saved scenes yet</h3>
              <p>Tune a preset or start from blank, then press “Save scene” in the Studio.</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={onCreateBlank}>
              <Plus size={16} aria-hidden="true" />
              Start creating
            </button>
          </div>
        )}
      </section>

      <section className="lib-section" aria-labelledby="uploads-heading">
        <div className="section-heading">
          <h2 id="uploads-heading">Uploaded images</h2>
          <span className="count-pill">{assets.length}</span>
        </div>
        {assets.length > 0 ? (
          <div className="library-grid">
            {assets.map((asset) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                applying={applyingKey === `asset:${asset.id}`}
                downloading={downloadingKey === `download:asset:${asset.id}`}
                onUse={onUseAsset}
                onApply={onApplyAsset}
                onDownload={onDownloadAsset}
                onDelete={(entry) => setDeleteTarget({ kind: 'asset', asset: entry })}
              />
            ))}
          </div>
        ) : (
          <div className="empty-inline">
            <span className="empty-inline-icon" aria-hidden="true">
              <Images size={18} />
            </span>
            <p>No uploads yet. Drop an image above to use it as a wallpaper or a Studio backdrop.</p>
          </div>
        )}
      </section>
        </>
      ) : (
        <section className="we-panel" aria-labelledby="we-heading">
          <div className="we-intro">
            <span className="eyebrow">
              <MonitorPlay size={13} aria-hidden="true" />
              WALLPAPER ENGINE
            </span>
            <h2 id="we-heading">Imported from Wallpaper Engine</h2>
            <p>
              Paste a Wallpaper Engine Workshop link, or a direct link to a wallpaper picture.
              Oninon imports the picture as a still image that you can set, download or tune in
              the Studio. Steam <code>.pkg</code> and scene files cannot be converted.
            </p>
            <form
              className="url-import"
              onSubmit={(event) => {
                event.preventDefault();
                void handleWeImport();
              }}
            >
              <div className="url-import-copy">
                <label htmlFor="we-url">Workshop link or picture link</label>
                <span>For example https://steamcommunity.com/sharedfiles/filedetails/?id=…</span>
              </div>
              <input
                id="we-url"
                type="url"
                inputMode="url"
                placeholder="https://steamcommunity.com/sharedfiles/filedetails/?id=…"
                value={weUrl}
                onChange={(event) => setWeUrl(event.target.value)}
                disabled={importingWe}
                spellCheck={false}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={importingWe || !weUrl.trim()}
              >
                {importingWe ? (
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                ) : (
                  <MonitorPlay size={15} aria-hidden="true" />
                )}
                {importingWe ? 'Importing…' : 'Import'}
              </button>
            </form>
          </div>

          <div className="section-heading">
            <h2>Wallpaper Engine imports</h2>
            <span className="count-pill">{weAssets.length}</span>
          </div>
          {weAssets.length > 0 ? (
            <div className="library-grid">
              {weAssets.map((asset) => (
                <AssetCard
                  key={asset.id}
                  asset={asset}
                  applying={applyingKey === `asset:${asset.id}`}
                  downloading={downloadingKey === `download:asset:${asset.id}`}
                  onUse={onUseAsset}
                  onApply={onApplyAsset}
                  onDownload={onDownloadAsset}
                  onDelete={(entry) => setDeleteTarget({ kind: 'asset', asset: entry })}
                />
              ))}
            </div>
          ) : (
            <div className="empty-inline">
              <span className="empty-inline-icon" aria-hidden="true">
                <MonitorPlay size={18} />
              </span>
              <p>No Wallpaper Engine imports yet. Paste a Workshop link above to import one.</p>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={dialogTitle}
        detail={dialogDetail}
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
