import type { DesktopBridge } from './types';

declare global {
  interface Window {
    oninon?: DesktopBridge;
  }
}

export {};
