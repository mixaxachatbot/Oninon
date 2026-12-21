import { useEffect } from 'react';

function readUnit(value: string | null, fallback: number, min: number, max: number): number {
  const number = value === null ? NaN : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/**
 * Full-screen click-through overlay for Fake OLED. It is loaded in its own tiny window
 * (`index.html?oled=1&dim=..&vignette=..`) by the Rust and Electron desktop apps.
 * It only dims the screen a little and adds a soft vignette, so blacks look deeper.
 */
export function OledOverlay() {
  useEffect(() => {
    document.documentElement.classList.add('oled-mode');
    document.body.classList.add('oled-mode');
    return () => {
      document.documentElement.classList.remove('oled-mode');
      document.body.classList.remove('oled-mode');
    };
  }, []);

  const params = new URLSearchParams(window.location.search);
  const dim = readUnit(params.get('dim'), 0.14, 0, 0.5);
  const vignette = readUnit(params.get('vignette'), 0.32, 0, 0.6);

  return (
    <div className="oled-overlay" aria-hidden="true">
      <div className="oled-overlay-dim" style={{ background: `rgba(0, 0, 0, ${dim})` }} />
      <div
        className="oled-overlay-vignette"
        style={{
          background: `radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 52%, rgba(0, 0, 0, ${vignette}) 100%)`,
        }}
      />
    </div>
  );
}
