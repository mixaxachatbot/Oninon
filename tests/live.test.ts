import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createLiveController } = require('../electron/live.cjs');

interface FakeWindowOptions {
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  frame?: boolean;
  show?: boolean;
  skipTaskbar?: boolean;
  focusable?: boolean;
  webPreferences?: Record<string, unknown>;
}

class FakeBrowserWindow {
  static instances: FakeBrowserWindow[] = [];
  static failNextLoad = false;

  options: FakeWindowOptions;
  destroyed = false;
  visible = false;
  ignoreMouse = false;
  opacity = 1;
  menu: unknown = 'default';
  url = '';
  closedHandlers: Array<() => void> = [];
  openHandler: ((details: unknown) => unknown) | null = null;
  navigationHandlers: Array<
    (event: { prevented: boolean; preventDefault: () => void }, url: string) => void
  > = [];
  webPreferences: Record<string, unknown>;
  calls: string[] = [];

  constructor(options: FakeWindowOptions) {
    this.options = options;
    this.webPreferences = options.webPreferences ?? {};
    FakeBrowserWindow.instances.push(this);
  }

  setMenu(menu: unknown): void {
    this.menu = menu;
  }

  setIgnoreMouseEvents(ignore: boolean): void {
    this.ignoreMouse = ignore;
  }

  setOpacity(value: number): void {
    this.opacity = value;
  }

  setVisibleOnAllWorkspaces(): void {
    this.calls.push('setVisibleOnAllWorkspaces');
  }

  async loadURL(url: string): Promise<void> {
    this.url = url;
    this.calls.push('loadURL');
    if (FakeBrowserWindow.failNextLoad) {
      FakeBrowserWindow.failNextLoad = false;
      throw new Error('ERR_LOAD_FAILED');
    }
  }

  showInactive(): void {
    this.calls.push('showInactive');
    this.visible = true;
  }

  show(): void {
    this.calls.push('show');
    this.visible = true;
  }

  isVisible(): boolean {
    return this.visible;
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.visible = false;
    this.emitClosed();
  }

  emitClosed(): void {
    const handlers = [...this.closedHandlers];
    this.closedHandlers = [];
    for (const handler of handlers) handler();
  }

  on(event: string, handler: (...args: unknown[]) => void): void {
    if (event === 'closed') this.closedHandlers.push(handler as () => void);
  }

  get webContents() {
    const self = this;
    return {
      setWindowOpenHandler(handler: (details: unknown) => unknown) {
        self.openHandler = handler;
      },
      on(event: string, handler: (...args: unknown[]) => void) {
        if (event === 'will-navigate') {
          self.navigationHandlers.push(
            handler as (
              event: { prevented: boolean; preventDefault: () => void },
              url: string,
            ) => void,
          );
        }
      },
    };
  }
}

function setup(rendererUrl = 'file:///tmp/app/dist/index.html') {
  FakeBrowserWindow.instances = [];
  FakeBrowserWindow.failNextLoad = false;
  const changes: boolean[] = [];
  const controller = createLiveController({
    BrowserWindow: FakeBrowserWindow,
    screen: {
      getPrimaryDisplay: () => ({
        bounds: { x: 40, y: 20, width: 1600, height: 900 },
        size: { width: 1600, height: 900 },
        scaleFactor: 1.5,
      }),
    },
    app: { getName: () => 'oninon' },
    preloadPath: '/tmp/app/electron/preload.cjs',
    rendererUrl,
    onLiveChange: (isLive: boolean) => changes.push(isLive),
  });
  return { controller, changes };
}

const payload = {
  scene: { id: 'scene-1', name: 'Test scene' },
  assets: {},
  name: 'Test scene',
};

describe('live wallpaper controller', () => {
  it('creates a click-through desktop window on the primary display', async () => {
    const { controller, changes } = setup();
    expect(controller.isActive()).toBe(false);
    expect(controller.getPayload()).toBeNull();
    expect(controller.liveUrl()).toBe('file:///tmp/app/dist/index.html?live=1');
    expect(controller.appName()).toBe('oninon');

    await expect(controller.start(payload)).resolves.toBe(true);
    const win = FakeBrowserWindow.instances[0];
    expect(FakeBrowserWindow.instances).toHaveLength(1);
    expect(win.options).toMatchObject({
      x: 40,
      y: 20,
      width: 1600,
      height: 900,
      frame: false,
      show: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      closable: false,
      skipTaskbar: true,
      focusable: false,
      title: 'oninon Live Wallpaper',
    });
    expect(win.webPreferences).toMatchObject({
      preload: '/tmp/app/electron/preload.cjs',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    });
    if (process.platform === 'linux' || process.platform === 'darwin') {
      expect(win.options.type).toBe('desktop');
    }
    expect(win.url).toBe('file:///tmp/app/dist/index.html?live=1');
    expect(win.menu).toBeNull();
    expect(win.ignoreMouse).toBe(true);
    expect(win.isVisible()).toBe(true);
    expect(controller.isActive()).toBe(true);
    expect(controller.getPayload()).toBe(payload);
    expect(controller.getWindow()).toBe(win);
    expect(changes).toEqual([]);

    expect(win.openHandler?.({})).toEqual({ action: 'deny' });
    const blocked = { prevented: false, preventDefault() { this.prevented = true; } };
    win.navigationHandlers[0](blocked, 'https://example.com');
    expect(blocked.prevented).toBe(true);
    const allowed = { prevented: false, preventDefault() { this.prevented = true; } };
    win.navigationHandlers[0](allowed, win.url);
    expect(allowed.prevented).toBe(false);
  });

  it('stops, destroys the window and notifies once', async () => {
    const { controller, changes } = setup();
    await controller.start(payload);
    const win = FakeBrowserWindow.instances[0];

    await expect(controller.stop()).resolves.toBe(true);
    expect(win.destroyed).toBe(true);
    expect(controller.isActive()).toBe(false);
    expect(controller.getPayload()).toBeNull();
    expect(controller.getWindow()).toBeNull();
    expect(changes).toEqual([false]);

    await expect(controller.stop()).resolves.toBe(false);
    expect(changes).toEqual([false]);
  });

  it('stops without notifying when requested', async () => {
    const { controller, changes } = setup();
    await controller.start(payload);
    await expect(controller.stop(false)).resolves.toBe(true);
    expect(changes).toEqual([]);
  });

  it('replaces a running live window when started again', async () => {
    const { controller, changes } = setup();
    await controller.start(payload);
    const first = FakeBrowserWindow.instances[0];
    await controller.start({ ...payload, name: 'Second scene' });
    const second = FakeBrowserWindow.instances[1];
    expect(FakeBrowserWindow.instances).toHaveLength(2);
    expect(first.destroyed).toBe(true);
    expect(second.destroyed).toBe(false);
    expect(controller.isActive()).toBe(true);
    expect(controller.getWindow()).toBe(second);
    expect(controller.getPayload()?.name).toBe('Second scene');
    expect(changes).toEqual([]);
  });

  it('clears state when the live window closes unexpectedly', async () => {
    const { controller, changes } = setup();
    await controller.start(payload);
    const win = FakeBrowserWindow.instances[0];
    win.emitClosed();
    expect(controller.isActive()).toBe(false);
    expect(controller.getPayload()).toBeNull();
    expect(controller.getWindow()).toBeNull();
    expect(changes).toEqual([false]);
  });

  it('rolls back cleanly when the page fails to load', async () => {
    const { controller, changes } = setup();
    FakeBrowserWindow.failNextLoad = true;
    await expect(controller.start(payload)).rejects.toThrow('ERR_LOAD_FAILED');
    const win = FakeBrowserWindow.instances[0];
    expect(win.destroyed).toBe(true);
    expect(controller.isActive()).toBe(false);
    expect(controller.getPayload()).toBeNull();
    expect(controller.getWindow()).toBeNull();
    expect(changes).toEqual([]);
  });

  it('keeps query strings when building the live URL', () => {
    const { controller } = setup('http://localhost:3000/index.html?theme=dark');
    expect(controller.liveUrl()).toBe('http://localhost:3000/index.html?theme=dark&live=1');
  });
});
