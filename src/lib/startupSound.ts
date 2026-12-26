/** Start-up sound: plays once each time the app opens. */

export const DEFAULT_STARTUP_SOUND = '/sounds/vista-startup.wav';
export const STARTUP_SOUND_KEY = 'oninon:startup-sound:custom:v1';
const MAX_CUSTOM_BYTES = 2 * 1024 * 1024;

let played = false;

/** The sound the user picked, or the built-in Vista sound. */
export function startupSoundSource(): string {
  try {
    return localStorage.getItem(STARTUP_SOUND_KEY) || DEFAULT_STARTUP_SOUND;
  } catch {
    return DEFAULT_STARTUP_SOUND;
  }
}

export function hasCustomStartupSound(): boolean {
  try {
    return Boolean(localStorage.getItem(STARTUP_SOUND_KEY));
  } catch {
    return false;
  }
}

/** Save a sound file the user picked. Returns an error message, or '' when it worked. */
export function saveCustomStartupSound(file: File): Promise<string> {
  if (!file.type.startsWith('audio/')) return Promise.resolve('Pick an audio file.');
  if (file.size > MAX_CUSTOM_BYTES) return Promise.resolve('Pick a file under 2 MB.');
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        localStorage.setItem(STARTUP_SOUND_KEY, String(reader.result));
        resolve('');
      } catch {
        resolve('This file is too large to save in this browser.');
      }
    };
    reader.onerror = () => resolve('Could not read this file.');
    reader.readAsDataURL(file);
  });
}

export function resetStartupSound(): void {
  try {
    localStorage.removeItem(STARTUP_SOUND_KEY);
  } catch {
    // Storage is not available; the default sound stays.
  }
}

/**
 * Play the start-up sound once. Browsers block audio until the user interacts,
 * so when that happens the sound plays on the first click or key press.
 */
export function playStartupSound(enabled: boolean): void {
  if (!enabled || played || typeof window === 'undefined') return;
  played = true;
  const audio = new Audio(startupSoundSource());
  audio.volume = 0.8;
  const play = () => {
    void audio.play().catch(() => {
      const retry = () => {
        window.removeEventListener('pointerdown', retry);
        window.removeEventListener('keydown', retry);
        void audio.play().catch(() => undefined);
      };
      window.addEventListener('pointerdown', retry, { once: true });
      window.addEventListener('keydown', retry, { once: true });
    });
  };
  play();
}
