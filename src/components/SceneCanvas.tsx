import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
} from 'react';
import type { Scene } from '../types';
import { renderScene, type SceneImageMap } from '../lib/renderer';
import { loadSceneImage } from '../lib/renderStill';
import { startTimeForScene } from '../lib/scene';

export interface SceneCanvasHandle {
  /** Current animation time in seconds. Used to capture the exact frame on screen. */
  getTime: () => number;
  /** Jump back to the initial frame. */
  restart: () => void;
}

export interface SceneCanvasProps {
  scene: Scene;
  assetUrls?: Record<string, string>;
  playing?: boolean;
  /** Maximum paint rate. Animation time stays real-time at lower values. */
  fps?: number;
  /** Backing resolution width in pixels. Height follows the aspect ratio. */
  renderWidth?: number;
  aspect?: number;
  initialTime?: number;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

/**
 * Shared animated preview surface. The same renderer draws cards, the Studio stage,
 * the live desktop window and exported still frames.
 */
export const SceneCanvas = forwardRef<SceneCanvasHandle, SceneCanvasProps>(
  function SceneCanvas(
    {
      scene,
      assetUrls,
      playing = true,
      fps = 60,
      renderWidth = 1280,
      aspect = 16 / 9,
      initialTime,
      className,
      style,
      ariaLabel,
    },
    ref,
  ) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const startTimeRef = useRef(initialTime ?? startTimeForScene(scene));
    const timeRef = useRef(startTimeRef.current);
    const sceneRef = useRef(scene);
    const playingRef = useRef(playing);
    const fpsRef = useRef(fps);
    const visibleRef = useRef(true);
    const needsPaintRef = useRef(true);
    const lastPaintRef = useRef(0);
    const widthRef = useRef(renderWidth);
    const aspectRef = useRef(aspect);
    const imagesRef = useRef<SceneImageMap>({});
    const loadedRef = useRef<{ key: string; image: HTMLImageElement } | null>(null);

    sceneRef.current = scene;
    playingRef.current = playing;
    fpsRef.current = fps;
    widthRef.current = renderWidth;
    aspectRef.current = aspect;

    useImperativeHandle(
      ref,
      () => ({
        getTime: () => timeRef.current,
        restart: () => {
          timeRef.current = startTimeRef.current;
          needsPaintRef.current = true;
        },
      }),
      [],
    );

    // Resize the backing store when the requested resolution or aspect changes.
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
      const nextWidth = Math.max(2, Math.round(renderWidth));
      const nextHeight = Math.max(2, Math.round(nextWidth / safeAspect));
      if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
        canvas.width = nextWidth;
        canvas.height = nextHeight;
      }
      needsPaintRef.current = true;
    }, [renderWidth, aspect]);

    // Any scene edit marks the canvas dirty. The loop paints on the next frame.
    useEffect(() => {
      needsPaintRef.current = true;
    }, [scene]);

    // Load the image layer (if any) once and keep it in a small lookup map.
    const assetId = scene.image?.assetId ?? null;
    const assetSrc = assetId && assetUrls ? assetUrls[assetId] : undefined;
    useEffect(() => {
      let cancelled = false;
      if (!assetId || !assetSrc) {
        loadedRef.current = null;
        imagesRef.current = {};
        needsPaintRef.current = true;
        return;
      }
      const key = `${assetId}\u0000${assetSrc.length}\u0000${assetSrc.slice(-48)}`;
      if (loadedRef.current?.key === key) {
        imagesRef.current = { [assetId]: loadedRef.current.image };
        needsPaintRef.current = true;
        return;
      }
      loadSceneImage(assetSrc)
        .then((image) => {
          if (cancelled) return;
          loadedRef.current = { key, image };
          imagesRef.current = { [assetId]: image };
          needsPaintRef.current = true;
        })
        .catch(() => {
          if (cancelled) return;
          loadedRef.current = null;
          imagesRef.current = {};
          needsPaintRef.current = true;
        });
      return () => {
        cancelled = true;
      };
    }, [assetId, assetSrc]);

    // Pause cards that scroll off screen.
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          const wasVisible = visibleRef.current;
          visibleRef.current = entry.isIntersecting;
          if (entry.isIntersecting && !wasVisible) needsPaintRef.current = true;
        },
        { rootMargin: '80px 0px', threshold: 0.01 },
      );
      observer.observe(canvas);
      return () => observer.disconnect();
    }, []);

    // One requestAnimationFrame loop per canvas. It paints only when needed.
    useEffect(() => {
      let raf = 0;
      let stopped = false;
      const paint = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;
        renderScene(ctx, sceneRef.current, canvas.width, canvas.height, timeRef.current, imagesRef.current);
      };
      const tick = (now: number) => {
        if (stopped) return;
        raf = requestAnimationFrame(tick);
        if (!visibleRef.current) return;
        const interval = 1000 / Math.max(1, Math.min(60, fpsRef.current));
        // Small tolerance: 60 Hz displays often report timestamps a hair under 16.67 ms apart.
        // Without it every second frame would be skipped and animation would drop to 30 FPS.
        const tolerance = Math.min(2, interval * 0.2);
        const ready = needsPaintRef.current || (playingRef.current && now - lastPaintRef.current >= interval - tolerance);
        if (!ready) return;
        if (playingRef.current) {
          const delta = lastPaintRef.current > 0 ? Math.min((now - lastPaintRef.current) / 1000, 0.1) : 0;
          timeRef.current += Math.max(0, delta);
        }
        needsPaintRef.current = false;
        lastPaintRef.current = now;
        paint();
      };
      raf = requestAnimationFrame(tick);
      return () => {
        stopped = true;
        cancelAnimationFrame(raf);
      };
    }, []);

    return (
      <canvas
        ref={canvasRef}
        className={className}
        style={style}
        role={ariaLabel ? 'img' : undefined}
        aria-label={ariaLabel}
        aria-hidden={ariaLabel ? undefined : true}
      />
    );
  },
);
