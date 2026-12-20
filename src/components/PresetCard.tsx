import { LoaderCircle, MonitorPlay, SlidersHorizontal } from 'lucide-react';
import type { Scene } from '../types';
import { startTimeForScene } from '../lib/scene';
import { SceneCanvas } from './SceneCanvas';

interface PresetCardProps {
  preset: Scene;
  index?: number;
  applying: boolean;
  onCustomize: (preset: Scene) => void;
  onApply: (preset: Scene) => void;
}

export function PresetCard({ preset, index, applying, onCustomize, onApply }: PresetCardProps) {
  const animated = preset.animated !== false;
  return (
    <article className="preset-card">
      <div className="card-preview">
        <SceneCanvas
          scene={preset}
          playing={animated}
          fps={24}
          renderWidth={480}
          initialTime={startTimeForScene(preset)}
          className="card-canvas"
        />
        <div className={`card-badge${animated ? '' : ' card-badge-still'}`}>
          {animated ? <span className="badge-dot" aria-hidden="true" /> : null}
          {animated ? 'ANIMATED' : 'STILL'}
        </div>
        <div className="card-actions">
          <button
            type="button"
            className="btn btn-light card-customize"
            onClick={() => onCustomize(preset)}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            Customize
          </button>
          <button
            type="button"
            className="card-apply"
            onClick={() => onApply(preset)}
            disabled={applying}
            aria-label={`Set ${preset.name} as wallpaper`}
            title="Set as wallpaper"
          >
            {applying ? (
              <LoaderCircle size={18} className="spin" aria-hidden="true" />
            ) : (
              <MonitorPlay size={18} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      <div className="card-meta">
        <div className="card-title-row">
          <h3>
            {index !== undefined ? (
              <span className="card-index" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
            ) : null}
            {preset.name}
          </h3>
          <div className="swatches" aria-hidden="true">
            {preset.colors.map((color, colorIndex) => (
              <span key={`${color}-${colorIndex}`} style={{ backgroundColor: color }} />
            ))}
          </div>
        </div>
        <p>
          <span className="meta-category">{preset.category}</span>
          {preset.tagline ? ` · ${preset.tagline}` : ''}
        </p>
      </div>
    </article>
  );
}
