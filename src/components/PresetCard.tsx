import { lazy, Suspense, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Download, LoaderCircle, MonitorPlay, SlidersHorizontal } from 'lucide-react';
import type { Scene } from '../types';
import { startTimeForScene } from '../lib/scene';

// The scene renderer is large. It loads only after the cached previews paint, and only
// when a card is on screen.
const SceneCanvas = lazy(() =>
  import('./SceneCanvas').then((module) => ({ default: module.SceneCanvas })),
);

interface PresetCardProps {
  preset: Scene;
  index?: number;
  applying: boolean;
  downloading: boolean;
  previewSrc?: string;
  onCustomize: (preset: Scene) => void;
  onApply: (preset: Scene) => void;
  onDownload: (preset: Scene) => void;
}

export function PresetCard({
  preset,
  index,
  applying,
  downloading,
  previewSrc,
  onCustomize,
  onApply,
  onDownload,
}: PresetCardProps) {
  const animated = preset.animated !== false;
  const previewRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [idle, setIdle] = useState(false);
  const fallback = `linear-gradient(${preset.angle || 140}deg, ${preset.colors[0]}, ${preset.colors[1]} 55%, ${preset.colors[2]})`;

  // Only cards on screen animate or paint a missing preview.
  useEffect(() => {
    const element = previewRef.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const scroller = element.closest('.main-scroll');
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setVisible(entry.isIntersecting);
      },
      {
        root: scroller instanceof Element ? scroller : null,
        rootMargin: '120px 0px',
        threshold: 0.01,
      },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Let cached still previews paint first. Live animation starts after a short pause.
  useEffect(() => {
    const timer = window.setTimeout(() => setIdle(true), 350);
    return () => window.clearTimeout(timer);
  }, []);

  const showLive = animated && visible && idle;

  // A soft spotlight follows the pointer over the preview.
  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const preview = previewRef.current;
    if (!preview) return;
    const rect = preview.getBoundingClientRect();
    preview.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    preview.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
  };

  return (
    <article className="preset-card" onPointerMove={handlePointerMove}>
      <div className="card-preview" ref={previewRef} style={{ background: fallback }}>
        {previewSrc ? (
          <img
            className="card-canvas card-preview-image"
            src={previewSrc}
            alt=""
            draggable={false}
          />
        ) : null}
        {showLive ? (
          <Suspense fallback={null}>
            <SceneCanvas
              scene={preset}
              playing
              fps={24}
              renderWidth={480}
              initialTime={startTimeForScene(preset)}
              className="card-canvas card-canvas-live"
            />
          </Suspense>
        ) : null}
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
          <div className="card-action-icons">
            <button
              type="button"
              className="card-apply card-download"
              onClick={() => onDownload(preset)}
              disabled={downloading}
              aria-label={`Download ${preset.name} as PNG`}
              title="Download PNG"
            >
              {downloading ? (
                <LoaderCircle size={18} className="spin" aria-hidden="true" />
              ) : (
                <Download size={18} aria-hidden="true" />
              )}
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
