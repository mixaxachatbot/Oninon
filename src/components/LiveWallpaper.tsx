import { useEffect, useState } from 'react';
import type { LivePayload } from '../types';
import { bridge } from '../lib/bridge';
import { startTimeForScene } from '../lib/scene';
import { SceneCanvas } from './SceneCanvas';

/** Full-window animated renderer used by the desktop wallpaper BrowserWindow. */
export function LiveWallpaper() {
  const [payload, setPayload] = useState<LivePayload | null>(null);
  const [error, setError] = useState('');
  const [size, setSize] = useState(() => ({
    width: Math.max(1, window.innerWidth),
    height: Math.max(1, window.innerHeight),
  }));

  useEffect(() => {
    document.documentElement.classList.add('live-mode');
    document.body.classList.add('live-mode');
    return () => {
      document.documentElement.classList.remove('live-mode');
      document.body.classList.remove('live-mode');
    };
  }, []);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let attempts = 0;
    const load = () => {
      bridge
        .getLivePayload()
        .then((data) => {
          if (!active) return;
          if (data) {
            setPayload(data);
            return;
          }
          // The page can ask before the main process has marked the layer active.
          attempts += 1;
          if (attempts < 25) timer = window.setTimeout(load, 100);
          else setError('No live wallpaper is active.');
        })
        .catch((reason: unknown) => {
          if (!active) return;
          console.error('Live wallpaper payload failed', reason);
          setError('The live wallpaper could not be loaded.');
        });
    };
    load();
    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const onResize = () =>
      setSize({
        width: Math.max(1, window.innerWidth),
        height: Math.max(1, window.innerHeight),
      });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (error) {
    return (
      <div className="live-empty" role="alert">
        {error}
      </div>
    );
  }
  if (!payload) return null;

  // Cap the backing resolution so the desktop layer keeps a steady 60 FPS on 4K screens.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const renderWidth = Math.min(1920, Math.max(960, Math.round(size.width * dpr)));
  const aspect = size.width / size.height;

  return (
    <div className="live-root">
      <SceneCanvas
        scene={payload.scene}
        assetUrls={payload.assets}
        playing={payload.scene.animated !== false}
        fps={60}
        renderWidth={renderWidth}
        aspect={aspect}
        initialTime={startTimeForScene(payload.scene)}
        forceAnimate
        ariaLabel={`${payload.name} live wallpaper`}
      />
    </div>
  );
}
