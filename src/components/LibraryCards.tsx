import { Download, LoaderCircle, MonitorPlay, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { Asset, Scene } from '../types';
import { formatBytes, formatRelativeDate } from '../lib/files';
import { effectCount, startTimeForScene } from '../lib/scene';
import { SceneCanvas } from './SceneCanvas';

interface SceneLibraryCardProps {
  scene: Scene;
  assetUrls: Record<string, string>;
  applying: boolean;
  downloading: boolean;
  onOpen: (scene: Scene) => void;
  onApply: (scene: Scene) => void;
  onDownload: (scene: Scene) => void;
  onDelete: (scene: Scene) => void;
}

export function SceneLibraryCard({
  scene,
  assetUrls,
  applying,
  downloading,
  onOpen,
  onApply,
  onDownload,
  onDelete,
}: SceneLibraryCardProps) {
  const layers = effectCount(scene);
  const imageMissing = Boolean(scene.image && !assetUrls[scene.image.assetId]);
  const backdrop = scene.image
    ? imageMissing
      ? 'Image missing · gradient shown'
      : 'Image backdrop'
    : 'Gradient backdrop';
  return (
    <article className="library-card">
      <div className="card-preview">
        <SceneCanvas
          scene={scene}
          assetUrls={assetUrls}
          playing={scene.animated !== false}
          fps={20}
          renderWidth={440}
          initialTime={startTimeForScene(scene)}
          className="card-canvas"
        />
        <div className="card-badge card-badge-muted">
          {scene.animated === false ? 'MY SCENE · STILL' : 'MY SCENE'}
        </div>
      </div>
      <div className="lib-body">
        <div className="lib-meta">
          <div className="lib-title-row">
            <h3 title={scene.name}>{scene.name}</h3>
            <span className="lib-date">{formatRelativeDate(scene.updatedAt)}</span>
          </div>
          <p>
            {backdrop} · {layers === 0 ? 'no motion layers' : `${layers} motion ${layers === 1 ? 'layer' : 'layers'}`}
          </p>
        </div>
        <div className="lib-actions">
          <button type="button" className="btn btn-secondary btn-sm lib-open" onClick={() => onOpen(scene)}>
            <SlidersHorizontal size={14} aria-hidden="true" />
            Open in Studio
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-bordered"
            onClick={() => onDownload(scene)}
            disabled={downloading}
            aria-label={`Download ${scene.name} as PNG`}
            title="Download PNG"
          >
            {downloading ? (
              <LoaderCircle size={16} className="spin" aria-hidden="true" />
            ) : (
              <Download size={16} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-bordered"
            onClick={() => onApply(scene)}
            disabled={applying}
            aria-label={`Set ${scene.name} as wallpaper`}
            title="Set as wallpaper"
          >
            {applying ? (
              <LoaderCircle size={16} className="spin" aria-hidden="true" />
            ) : (
              <MonitorPlay size={16} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-bordered icon-btn-danger"
            onClick={() => onDelete(scene)}
            aria-label={`Delete ${scene.name}`}
            title="Delete scene"
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}

interface AssetCardProps {
  asset: Asset;
  applying: boolean;
  downloading: boolean;
  onUse: (asset: Asset) => void;
  onApply: (asset: Asset) => void;
  onDownload: (asset: Asset) => void;
  onDelete: (asset: Asset) => void;
}

export function AssetCard({
  asset,
  applying,
  downloading,
  onUse,
  onApply,
  onDownload,
  onDelete,
}: AssetCardProps) {
  return (
    <article className="library-card asset-card">
      <div className="asset-thumb">
        <img src={asset.dataUrl} alt="" draggable={false} />
        <div className="card-badge card-badge-muted">UPLOAD</div>
      </div>
      <div className="lib-body">
        <div className="lib-meta">
          <div className="lib-title-row">
            <h3 title={asset.name}>{asset.name}</h3>
            <span className="lib-date">{formatRelativeDate(asset.createdAt)}</span>
          </div>
          <p>
            {asset.width} × {asset.height} · {formatBytes(asset.size)}
          </p>
        </div>
        <div className="lib-actions">
          <button type="button" className="btn btn-secondary btn-sm lib-open" onClick={() => onUse(asset)}>
            <SlidersHorizontal size={14} aria-hidden="true" />
            Use in Studio
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-bordered"
            onClick={() => onDownload(asset)}
            disabled={downloading}
            aria-label={`Download ${asset.name} as PNG`}
            title="Download PNG"
          >
            {downloading ? (
              <LoaderCircle size={16} className="spin" aria-hidden="true" />
            ) : (
              <Download size={16} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-bordered"
            onClick={() => onApply(asset)}
            disabled={applying}
            aria-label={`Set ${asset.name} as still wallpaper`}
            title="Set as still wallpaper"
          >
            {applying ? (
              <LoaderCircle size={16} className="spin" aria-hidden="true" />
            ) : (
              <MonitorPlay size={16} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-bordered icon-btn-danger"
            onClick={() => onDelete(asset)}
            aria-label={`Delete ${asset.name}`}
            title="Delete upload"
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
