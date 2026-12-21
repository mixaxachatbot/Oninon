import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

type Listener = (...args: unknown[]) => void;

class Emitter {
  listeners = new Map<string, Listener[]>();

  on(event: string, listener: Listener): this {
    const group = this.listeners.get(event) ?? [];
    group.push(listener);
    this.listeners.set(event, group);
    return this;
  }

  once(event: string, listener: Listener): this {
    const wrapper: Listener = (...args: unknown[]) => {
      this.removeListener(event, wrapper);
      listener(...args);
    };
    return this.on(event, wrapper);
  }

  removeListener(event: string, listener: Listener): this {
    this.listeners.set(
      event,
      (this.listeners.get(event) ?? []).filter((entry) => entry !== listener),
    );
    return this;
  }

  emit(event: string, ...args: unknown[]): boolean {
    const group = [...(this.listeners.get(event) ?? [])];
    for (const listener of group) listener(...args);
    return group.length > 0;
  }
}

class MockBrowserWindow extends Emitter {
  static instances: MockBrowserWindow[] = [];
  static failNextDesktopLoad = false;

  options: Record<string, any>;
  destroyed = false;
  visible = false;
  ignoreMouse = false;
  opacity = 1;
  url = '';
  sent: Array<{ channel: string; payload: unknown }> = [];
  webContents: Record<string, any>;
  openHandler: ((details: unknown) => unknown) | null = null;

  constructor(options: Record<string, any>) {
    super();
    this.options = options;
    this.webContents = {
      send: (channel: string, payload: unknown) => {
        this.sent.push({ channel, payload });
      },
      setWindowOpenHandler: (handler: (details: unknown) => unknown) => {
        this.openHandler = handler;
      },
      on: () => undefined,
    };
    MockBrowserWindow.instances.push(this);
  }

  loadURL(url: string): Promise<void> {
    this.url = url;
    if (this.options.type === 'desktop' && MockBrowserWindow.failNextDesktopLoad) {
      MockBrowserWindow.failNextDesktopLoad = false;
      return Promise.reject(new Error('simulated live window failure'));
    }
    return Promise.resolve();
  }

  once(event: string, listener: Listener): this {
    super.once(event, listener);
    if (event === 'ready-to-show') {
      // The main window shows itself when ready; tests do not need the event.
    }
    return this;
  }

  setMenu(): void {
    // no-op in the mock
  }

  setIgnoreMouseEvents(ignore: boolean): void {
    this.ignoreMouse = ignore;
  }

  setOpacity(value: number): void {
    this.opacity = value;
  }

  setAlwaysOnTop(alwaysOnTop: boolean, level?: string): void {
    (this as Record<string, unknown>).alwaysOnTop = { alwaysOnTop, level };
  }

  setVisibleOnAllWorkspaces(): void {
    // no-op in the mock
  }

  showInactive(): void {
    this.visible = true;
  }

  show(): void {
    this.visible = true;
  }

  isVisible(): boolean {
    return this.visible;
  }

  isMinimized(): boolean {
    return false;
  }

  restore(): void {
    // no-op in the mock
  }

  focus(): void {
    // no-op in the mock
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.visible = false;
    this.emit('closed');
  }
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oninon-main-test-'));
const userData = path.join(root, 'userData');
const home = path.join(root, 'home');
const pictures = path.join(root, 'pictures');
const binDir = path.join(root, 'bin');
const emptyBin = path.join(root, 'empty-bin');
const gsettingsLog = path.join(root, 'gsettings.log');
const wallpapersDir = path.join(userData, 'wallpapers');

fs.mkdirSync(binDir, { recursive: true });
fs.mkdirSync(emptyBin, { recursive: true });
fs.writeFileSync(
  path.join(binDir, 'gsettings'),
  `#!/bin/sh\nprintf '%s\\n' "$@" >> "$BM_CALL_LOG"\nif [ "$1" = "list-schemas" ]; then\n  echo org.gnome.desktop.interface\n  echo org.gnome.shell.extensions.dash-to-dock\nfi\nexit 0\n`,
  { mode: 0o755 },
);

const png = Buffer.alloc(32);
png[0] = 0x89;
png[1] = 0x50;
png[2] = 0x4e;
png[3] = 0x47;
const pngDataUrl = `data:image/png;base64,${png.toString('base64')}`;

const ipcHandlers = new Map<string, (event: unknown, payload?: unknown) => Promise<any> | any>();
let saveDialogResult: { canceled?: boolean; filePath?: string } = { canceled: true };
let lastSaveOptions: Record<string, any> | null = null;
const appMock: Record<string, any> = Object.assign(new Emitter(), {
  isPackaged: false,
  name: 'oninon',
  quitCalled: 0,
  requestSingleInstanceLock: () => true,
  whenReady: () => Promise.resolve(),
  getVersion: () => '1.0.0',
  getName: () => 'oninon',
  setAppUserModelId: () => undefined,
  isReady: () => true,
  quit: () => {
    appMock.quitCalled += 1;
  },
  getPath: (name: string) => {
    if (name === 'userData') return userData;
    if (name === 'home') return home;
    if (name === 'pictures') return pictures;
    if (name === 'temp') return path.join(root, 'temp');
    return root;
  },
});

const electronMock = {
  app: appMock,
  BrowserWindow: MockBrowserWindow,
  Menu: {
    setApplicationMenu: () => undefined,
    buildFromTemplate: (template: unknown) => template,
  },
  dialog: {
    showSaveDialog: async (_window: unknown, options: Record<string, any>) => {
      lastSaveOptions = options;
      return saveDialogResult;
    },
    showErrorBox: () => undefined,
  },
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, payload?: unknown) => Promise<any> | any) => {
      ipcHandlers.set(channel, handler);
    },
  },
  screen: {
    getPrimaryDisplay: () => ({
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      size: { width: 1920, height: 1080 },
      scaleFactor: 1,
    }),
    getAllDisplays: () => [
      {
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        size: { width: 1920, height: 1080 },
        scaleFactor: 1,
      },
    ],
  },
  session: {
    defaultSession: {
      setPermissionRequestHandler: () => undefined,
    },
  },
  shell: {
    openExternal: async (url: string) => {
      lastOpenedUrl = url;
      return true;
    },
  },
};

let lastOpenedUrl = '';

const savedEnv = { ...process.env };
const Module = require('node:module') as {
  _load: (request: string, parent: unknown, isMain?: boolean) => unknown;
};
const originalLoad = Module._load;
let mainWindow: MockBrowserWindow;
let mainEvent: { sender: unknown };
let invoke: (channel: string, payload?: unknown, event?: unknown) => Promise<any>;
const { announceFirstLaunch } = require('../electron/firstLaunch.cjs');

beforeAll(async () => {
  process.env.PATH = `${binDir}:/usr/bin:/bin`;
  process.env.XDG_CURRENT_DESKTOP = 'GNOME';
  process.env.DESKTOP_SESSION = 'gnome';
  process.env.GDMSESSION = 'gnome';
  process.env.BM_CALL_LOG = gsettingsLog;
  delete process.env.KDE_FULL_SESSION;
  delete process.env.SWAYSOCK;
  delete process.env.SWAY_PID;
  delete process.env.HYPRLAND_INSTANCE_SIGNATURE;
  delete process.env.VITE_DEV_SERVER_URL;

  Module._load = function (request: string, parent: unknown, isMain?: boolean) {
    if (request === 'electron') return electronMock;
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    require('../electron/main.cjs');
  } finally {
    Module._load = originalLoad;
  }
  // Let app.whenReady().then(...) finish registering IPC handlers and creating the window.
  await new Promise<void>((resolve) => setImmediate(resolve));
  mainWindow = MockBrowserWindow.instances[0];
  mainEvent = { sender: mainWindow.webContents };
  invoke = (channel, payload, event = mainEvent) => {
    const handler = ipcHandlers.get(channel);
    if (!handler) throw new Error(`No IPC handler registered for ${channel}`);
    return Promise.resolve(handler(event, payload));
  };
});

afterAll(() => {
  vi.restoreAllMocks();
  for (const key of Object.keys(process.env)) {
    if (!(key in savedEnv)) delete process.env[key];
  }
  Object.assign(process.env, savedEnv);
  fs.rmSync(root, { recursive: true, force: true });
});

const PNG_FILE = /wallpaper-\d+\.png$/;

describe('Electron main process wiring', () => {
  it('creates the main window with safe web preferences and registers IPC handlers', () => {
    expect(MockBrowserWindow.instances.length).toBeGreaterThanOrEqual(1);
    expect(mainWindow.options).toMatchObject({
      width: 1480,
      height: 940,
      minWidth: 1040,
      minHeight: 700,
      title: 'Oninon',
      show: false,
    });
    expect(mainWindow.options.webPreferences).toMatchObject({
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    });
    expect(mainWindow.options.webPreferences.preload).toBe(
      path.join(process.cwd(), 'electron', 'preload.cjs'),
    );
    expect(mainWindow.url.startsWith('file:')).toBe(true);
    expect(mainWindow.url.endsWith('/dist/index.html')).toBe(true);
    expect([...ipcHandlers.keys()].sort()).toEqual(
      [
        'addons:run',
        'app:info',
        'auth:get-token',
        'auth:signin',
        'auth:signout',
        'export:image',
        'live:get-payload',
        'oled:get',
        'oled:set',
        'optimizer:clean',
        'optimizer:info',
        'updates:get-state',
        'updates:install',
        'updates:retry',
        'wallpaper:apply',
        'wallpaper:get-state',
        'wallpaper:stop-live',
      ].sort(),
    );
    expect(mainWindow.openHandler?.({})).toEqual({ action: 'deny' });
  });

  it('runs the oninon first-launch greeting and saves its marker', () => {
    expect(fs.existsSync(path.join(userData, 'first-launch.json'))).toBe(true);
    // A second launch finds the marker, so the greeting is not printed again.
    const printed: string[] = [];
    expect(announceFirstLaunch(userData, (message: string) => printed.push(message))).toBe(false);
    expect(printed).toEqual([]);
  });

  it('reports app info and an empty initial wallpaper state', async () => {
    await expect(invoke('app:info')).resolves.toEqual({
      version: '1.0.0',
      platform: process.platform,
      arch: process.arch,
      isDesktop: true,
    });
    await expect(invoke('wallpaper:get-state')).resolves.toEqual({
      live: false,
      mode: 'still',
      name: '',
    });
    await expect(invoke('live:get-payload')).resolves.toBeNull();
  });

  it('signs in through the browser handoff, stores the token and signs out', async () => {
    lastOpenedUrl = '';
    const pending = invoke('auth:signin');
    for (let i = 0; i < 100 && !lastOpenedUrl; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(lastOpenedUrl).toMatch(/^https:\/\/backround-maker-u9pzqx\.freebuff\.site\/auth\/desktop\/start\?port=\d+&state=[a-f0-9]+$/);
    const opened = new URL(lastOpenedUrl);
    const port = opened.searchParams.get('port');
    expect(opened.searchParams.get('state')).toMatch(/^[a-f0-9]{48}$/);
    const token = 'eyJzdWIiOiJnb29nbGU6MSIsImV4cCI6OTk5OTk5OTk5OTk5OX0.c2lnbmF0dXJl';

    // A wrong state is refused and does not store a token.
    const bad = await fetch(`http://127.0.0.1:${port}/callback?state=wrong&token=${token}`);
    expect(bad.status).toBe(400);
    await expect(pending).resolves.toEqual({ ok: false, message: 'Sign-in did not finish. Try again.' });
    await expect(invoke('auth:get-token')).resolves.toBe('');

    // The real callback needs a new sign-in because the failed one ended the first listener.
    lastOpenedUrl = '';
    const second = invoke('auth:signin');
    for (let i = 0; i < 100 && !lastOpenedUrl; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const openedAgain = new URL(lastOpenedUrl);
    const goodState = openedAgain.searchParams.get('state');
    const good = await fetch(
      `http://127.0.0.1:${openedAgain.searchParams.get('port')}/callback?state=${goodState}&token=${encodeURIComponent(token)}`,
    );
    expect(good.status).toBe(200);
    expect(await good.text()).toContain('You are signed in');
    await expect(second).resolves.toEqual({ ok: true, token });
    await expect(invoke('auth:get-token')).resolves.toBe(token);
    expect(JSON.parse(fs.readFileSync(path.join(userData, 'account-session.json'), 'utf8'))).toEqual({
      token,
    });
    await expect(invoke('auth:signout')).resolves.toEqual({ ok: true });
    await expect(invoke('auth:get-token')).resolves.toBe('');
  });

  it('sets a still wallpaper through the native Linux backend and saves the PNG', async () => {
    mainWindow.sent.length = 0;
    const result = await invoke('wallpaper:apply', {
      mode: 'still',
      pngDataUrl,
      name: 'Morning test',
    });
    expect(result).toMatchObject({
      ok: true,
      mode: 'still',
      method: 'gnome-gsettings',
      message: 'Still wallpaper is on your desktop.',
    });
    expect(result.path).toMatch(PNG_FILE);
    expect(path.dirname(result.path)).toBe(wallpapersDir);
    expect(fs.readFileSync(result.path).equals(png)).toBe(true);

    const log = fs.readFileSync(gsettingsLog, 'utf8');
    expect(log).toContain('org.gnome.desktop.background');
    expect(log).toContain('picture-uri');
    expect(log).toContain('org.gnome.desktop.screensaver');
    expect(log).toContain(`file://${result.path}`);

    const state = await invoke('wallpaper:get-state');
    expect(state).toMatchObject({
      live: false,
      mode: 'still',
      name: 'Morning test',
      path: result.path,
    });
    expect(Number.isFinite(state.appliedAt)).toBe(true);
    expect(mainWindow.sent.at(-1)).toEqual({
      channel: 'wallpaper:state-changed',
      payload: state,
    });
  });

  it('rejects disallowed senders and malformed wallpaper requests', async () => {
    const wrongSender = await invoke(
      'wallpaper:apply',
      { mode: 'still', pngDataUrl, name: 'Nope' },
      { sender: {} },
    );
    expect(wrongSender).toEqual({ ok: false, message: 'This wallpaper request is not allowed.' });

    await expect(invoke('wallpaper:apply', null)).resolves.toEqual({
      ok: false,
      message: 'The wallpaper request is empty.',
    });
    await expect(invoke('wallpaper:apply', { mode: 'video', pngDataUrl })).resolves.toEqual({
      ok: false,
      message: 'Unknown wallpaper mode.',
    });
    await expect(
      invoke('wallpaper:apply', { mode: 'still', pngDataUrl: 'data:image/jpeg;base64,AAAA' }),
    ).resolves.toEqual({ ok: false, message: 'The wallpaper must be a PNG image.' });
    await expect(
      invoke('wallpaper:apply', { mode: 'still', pngDataUrl: 'data:image/png;base64,!!!!' }),
    ).resolves.toEqual({ ok: false, message: 'The wallpaper image data is corrupted.' });
    await expect(
      invoke('wallpaper:apply', { mode: 'still', pngDataUrl: 'data:image/png;base64,AAAA' }),
    ).resolves.toEqual({ ok: false, message: 'The wallpaper image is not valid PNG data.' });

    const invalidLive = await invoke('wallpaper:apply', {
      mode: 'live',
      pngDataUrl,
      name: 'Bad live scene',
      scene: null,
    });
    expect(invalidLive).toEqual({
      ok: false,
      message: 'The live scene data is missing or invalid.',
    });
    const state = await invoke('wallpaper:get-state');
    expect(state.name).toBe('Morning test');
    expect(state.live).toBe(false);
  });

  it('starts a live desktop layer, returns its payload, and stops it', async () => {
    mainWindow.sent.length = 0;
    const scene = {
      id: 'scene-live',
      name: 'Live test',
      colors: ['#03040d', '#151a4a', '#6d5efc'],
      effects: {},
      image: null,
    };
    const assets = { 'asset-1': 'data:image/png;base64,AAAA' };
    const before = MockBrowserWindow.instances.length;
    const stillCallsBefore = fs.existsSync(gsettingsLog) ? fs.readFileSync(gsettingsLog, 'utf8') : '';
    const result = await invoke('wallpaper:apply', {
      mode: 'live',
      pngDataUrl,
      name: 'Live test',
      scene,
      assets,
    });
    expect(result).toMatchObject({
      ok: true,
      mode: 'live',
      method: 'live-desktop',
    });
    expect(result.message).toContain('Live desktop is playing.');
    expect(result.message).toContain('Keep Oninon open');
    expect(result.path).toMatch(PNG_FILE);
    // Live mode must leave the desktop wallpaper alone so quitting shows the user's own one.
    expect(fs.existsSync(gsettingsLog) ? fs.readFileSync(gsettingsLog, 'utf8') : '').toBe(
      stillCallsBefore,
    );

    expect(MockBrowserWindow.instances).toHaveLength(before + 1);
    const liveWindow = MockBrowserWindow.instances.at(-1)!;
    expect(liveWindow.options.type).toBe('desktop');
    expect(liveWindow.options).toMatchObject({
      frame: false,
      skipTaskbar: true,
      width: 1920,
      height: 1080,
    });
    expect(liveWindow.url).toBe(`${mainWindow.url}?live=1`);
    expect(liveWindow.ignoreMouse).toBe(true);
    expect(liveWindow.isVisible()).toBe(true);
    expect(liveWindow.destroyed).toBe(false);

    const state = await invoke('wallpaper:get-state');
    expect(state).toMatchObject({ live: true, mode: 'live', name: 'Live test' });
    expect(mainWindow.sent.at(-1)).toEqual({
      channel: 'wallpaper:state-changed',
      payload: state,
    });
    await expect(invoke('live:get-payload')).resolves.toEqual({
      scene,
      assets,
      name: 'Live test',
    });

    mainWindow.sent.length = 0;
    const stopped = await invoke('wallpaper:stop-live');
    expect(stopped.ok).toBe(true);
    expect(stopped.state).toMatchObject({ live: false, mode: 'still' });
    expect(liveWindow.destroyed).toBe(true);
    expect(mainWindow.sent).toHaveLength(1);
    expect(mainWindow.sent[0].channel).toBe('wallpaper:state-changed');
    expect((mainWindow.sent[0].payload as { live: boolean }).live).toBe(false);
    await expect(invoke('live:get-payload')).resolves.toBeNull();

    // Stopping again is a harmless no-op and does not broadcast.
    const again = await invoke('wallpaper:stop-live');
    expect(again.ok).toBe(true);
    expect(mainWindow.sent).toHaveLength(1);
    await expect(
      invoke('wallpaper:stop-live', undefined, { sender: {} }),
    ).resolves.toEqual({ ok: false, message: 'This request is not allowed.' });
  });

  it('falls back to the still wallpaper when the live window fails', async () => {
    mainWindow.sent.length = 0;
    MockBrowserWindow.failNextDesktopLoad = true;
    const result = await invoke('wallpaper:apply', {
      mode: 'live',
      pngDataUrl,
      name: 'Fallback test',
      scene: {
        id: 'scene-fallback',
        name: 'Fallback',
        colors: ['#000000', '#111111', '#222222'],
        effects: {},
        image: null,
      },
    });
    expect(result).toMatchObject({
      ok: true,
      mode: 'still',
      fallback: true,
      method: 'gnome-gsettings',
    });
    expect(result.message).toContain('a still wallpaper was set instead');
    expect(result.message).toContain('simulated live window failure');
    expect(MockBrowserWindow.instances.at(-1)!.destroyed).toBe(true);

    const state = await invoke('wallpaper:get-state');
    expect(state).toMatchObject({ live: false, mode: 'still', name: 'Fallback test' });
    expect(mainWindow.sent.at(-1)).toEqual({
      channel: 'wallpaper:state-changed',
      payload: state,
    });
    await expect(invoke('live:get-payload')).resolves.toBeNull();
  });

  it('explains both failures when live mode and the still fallback cannot run', async () => {
    const savedPath = process.env.PATH;
    process.env.PATH = emptyBin;
    MockBrowserWindow.failNextDesktopLoad = true;
    try {
      const result = await invoke('wallpaper:apply', {
        mode: 'live',
        pngDataUrl,
        name: 'No backend',
        scene: {
          id: 'scene-none',
          name: 'None',
          colors: ['#000000', '#111111', '#222222'],
          effects: {},
          image: null,
        },
      });
      expect(result.ok).toBe(false);
      expect(result.message).toContain('The wallpaper could not be set.');
      expect(result.message).toContain('Live mode also failed: simulated live window failure');
    } finally {
      process.env.PATH = savedPath;
    }
    const state = await invoke('wallpaper:get-state');
    expect(state.name).toBe('Fallback test');
  });

  it('exports a PNG through the save dialog, appending .png and sanitizing the name', async () => {
    saveDialogResult = { canceled: false, filePath: path.join(root, 'exported-art') };
    lastSaveOptions = null;
    const result = await invoke('export:image', {
      pngDataUrl,
      suggestedName: 'My: Scene?.png',
    });
    expect(result).toEqual({ ok: true, path: path.join(root, 'exported-art.png') });
    expect(fs.readFileSync(path.join(root, 'exported-art.png')).equals(png)).toBe(true);
    const saveOptions = lastSaveOptions as Record<string, any> | null;
    expect(saveOptions?.defaultPath).toBe(path.join(pictures, 'My Scene.png'));
    expect(saveOptions?.filters).toEqual([{ name: 'PNG image', extensions: ['png'] }]);

    saveDialogResult = { canceled: false, filePath: path.join(root, 'already.png') };
    const alreadyPng = await invoke('export:image', { pngDataUrl, suggestedName: '   ' });
    expect(alreadyPng).toEqual({ ok: true, path: path.join(root, 'already.png') });
    expect((lastSaveOptions as Record<string, any> | null)?.defaultPath).toBe(
      path.join(pictures, 'wallpaper.png'),
    );

    saveDialogResult = { canceled: true };
    await expect(invoke('export:image', { pngDataUrl, suggestedName: 'x.png' })).resolves.toEqual({
      ok: false,
      canceled: true,
    });

    const bad = await invoke('export:image', { pngDataUrl: 'not-a-png', suggestedName: 'x.png' });
    expect(bad.ok).toBe(false);
    expect(bad.message).toBe('The wallpaper must be a PNG image.');

    await expect(
      invoke('export:image', { pngDataUrl, suggestedName: 'x.png' }, { sender: {} }),
    ).resolves.toEqual({ ok: false, message: 'This request is not allowed.' });
  });

  it('exports JPG and WebP images with the matching extension and filter', async () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(28)]);
    saveDialogResult = { canceled: false, filePath: path.join(root, 'exported-jpg') };
    const jpgResult = await invoke('export:image', {
      pngDataUrl: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
      suggestedName: 'Green Sky Lights.jpg',
    });
    expect(jpgResult).toEqual({ ok: true, path: path.join(root, 'exported-jpg.jpg') });
    expect(fs.readFileSync(path.join(root, 'exported-jpg.jpg')).equals(jpeg)).toBe(true);
    expect((lastSaveOptions as Record<string, any> | null)?.filters).toEqual([
      { name: 'JPEG image', extensions: ['jpg', 'jpeg'] },
    ]);

    const webp = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.from([0, 0, 0, 0]),
      Buffer.from('WEBP', 'ascii'),
      Buffer.alloc(8),
    ]);
    saveDialogResult = { canceled: false, filePath: path.join(root, 'exported-webp.jpeg') };
    const webpResult = await invoke('export:image', {
      pngDataUrl: `data:image/webp;base64,${webp.toString('base64')}`,
      suggestedName: 'Green Sky Lights.webp',
    });
    expect(webpResult).toEqual({ ok: true, path: path.join(root, 'exported-webp.jpeg.webp') });
    expect(fs.readFileSync(path.join(root, 'exported-webp.jpeg.webp')).equals(webp)).toBe(true);
    expect((lastSaveOptions as Record<string, any> | null)?.filters).toEqual([
      { name: 'WebP image', extensions: ['webp'] },
    ]);
  });

  it('keeps only the four newest wallpaper files in userData', async () => {
    expect(fs.existsSync(wallpapersDir)).toBe(true);
    const nowSpy = vi.spyOn(Date, 'now');
    let clock = Date.now() + 60_000;
    nowSpy.mockImplementation(() => {
      clock += 1000;
      return clock;
    });
    const created: string[] = [];
    try {
      for (let index = 0; index < 5; index += 1) {
        const result = await invoke('wallpaper:apply', {
          mode: 'still',
          pngDataUrl,
          name: `Prune ${index}`,
        });
        expect(result.ok).toBe(true);
        created.push(path.basename(result.path));
      }
    } finally {
      nowSpy.mockRestore();
    }
    expect(new Set(created).size).toBe(5);
    const remaining = fs.readdirSync(wallpapersDir).sort();
    expect(remaining).toHaveLength(4);
    expect(remaining).toEqual(created.slice(1).sort());
    for (const file of remaining) expect(file).toMatch(/^wallpaper-\d+\.png$/);
  });

  it('saves a PNG for ChromeOS instead of calling Linux wallpaper tools', async () => {
    mainWindow.sent.length = 0;
    process.env.CHROMEOS_RELEASE_NAME = 'Chrome OS';
    const windowsBefore = MockBrowserWindow.instances.length;
    try {
      const stillResult = await invoke('wallpaper:apply', {
        mode: 'still',
        pngDataUrl,
        name: 'Chromebook art',
      });
      expect(stillResult).toMatchObject({
        ok: true,
        mode: 'still',
        method: 'chromeos-png',
        fallback: false,
      });
      expect(stillResult.path).toBe(path.join(pictures, 'oninon', 'Chromebook art.png'));
      expect(fs.readFileSync(stillResult.path).equals(png)).toBe(true);
      expect(stillResult.message).toContain('ChromeOS controls the desktop wallpaper');
      expect(stillResult.message).toContain('Settings → Wallpaper');
      expect(await invoke('wallpaper:get-state')).toMatchObject({
        live: false,
        mode: 'still',
        name: 'Chromebook art',
        path: stillResult.path,
      });

      // Applying the same name again keeps the first file and adds a timestamp.
      const second = await invoke('wallpaper:apply', {
        mode: 'still',
        pngDataUrl,
        name: 'Chromebook art',
      });
      expect(second.path).not.toBe(stillResult.path);
      expect(second.path).toMatch(/Chromebook art-\d+\.png$/);
      expect(fs.existsSync(stillResult.path)).toBe(true);

      const liveResult = await invoke('wallpaper:apply', {
        mode: 'live',
        pngDataUrl,
        name: 'Live on Chromebook',
        scene: {
          id: 'scene-chromeos',
          name: 'Live on Chromebook',
          colors: ['#000000', '#111111', '#222222'],
          effects: {},
          image: null,
        },
      });
      expect(liveResult).toMatchObject({
        ok: true,
        mode: 'still',
        fallback: true,
        method: 'chromeos-png',
      });
      expect(liveResult.message).toContain('cannot show live wallpapers');
      expect(path.dirname(liveResult.path)).toBe(path.join(pictures, 'oninon'));
      expect(MockBrowserWindow.instances).toHaveLength(windowsBefore);
      await expect(invoke('wallpaper:get-state')).resolves.toMatchObject({
        live: false,
        mode: 'still',
        name: 'Live on Chromebook',
      });
    } finally {
      delete process.env.CHROMEOS_RELEASE_NAME;
    }
  });

  it('applies Linux add-ons through gsettings and refuses add-ons for other systems', async () => {
    const before = fs.readFileSync(gsettingsLog, 'utf8');
    const dark = await invoke('addons:run', { id: 'linux-dark-style', enable: true });
    expect(dark).toEqual({ ok: true, message: 'GNOME apps now use the dark style.' });
    const dock = await invoke('addons:run', { id: 'linux-transparent-panel', enable: true });
    expect(dock).toEqual({ ok: true, message: 'The dock is now see-through.' });
    const animations = await invoke('addons:run', { id: 'linux-animations', enable: true });
    expect(animations.ok).toBe(true);
    const hideDock = await invoke('addons:run', { id: 'linux-autohide-dock', enable: true });
    expect(hideDock.ok).toBe(true);
    const log = fs.readFileSync(gsettingsLog, 'utf8').slice(before.length);
    expect(log).toContain('color-scheme\nprefer-dark');
    expect(log).toContain('background-opacity\n0.45');
    expect(log).toContain('enable-animations\nfalse');
    expect(log).toContain('autohide\ntrue');

    await expect(invoke('addons:run', { id: 'linux-dark-style', enable: false })).resolves.toMatchObject({
      ok: true,
    });
    expect(fs.readFileSync(gsettingsLog, 'utf8')).toContain('color-scheme\ndefault');

    const otherSystem = await invoke('addons:run', { id: 'win-dark-mode', enable: true });
    expect(otherSystem).toEqual({ ok: false, message: 'This add-on is not for Linux.' });
    await expect(
      invoke('addons:run', { id: 'linux-dark-style', enable: true }, { sender: {} }),
    ).resolves.toEqual({ ok: false, message: 'This request is not allowed.' });
  });

  it('reports optimizer info and cleans old temp files and old app wallpapers', async () => {
    const info = await invoke('optimizer:info');
    expect(info.cores).toBeGreaterThan(0);
    expect(info.memoryMb).toBeGreaterThan(0);
    expect(info.freeMemoryMb).toBeGreaterThanOrEqual(0);
    await expect(invoke('optimizer:info', undefined, { sender: {} })).resolves.toEqual({
      cores: 0,
      memoryMb: 0,
      freeMemoryMb: 0,
    });

    const tempDir = path.join(root, 'temp');
    fs.mkdirSync(tempDir, { recursive: true });
    const oldFile = path.join(tempDir, 'old-log.txt');
    const newFile = path.join(tempDir, 'new-log.txt');
    fs.writeFileSync(oldFile, 'x'.repeat(2048));
    fs.writeFileSync(newFile, 'fresh');
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    fs.utimesSync(oldFile, twoDaysAgo, twoDaysAgo);
    const cleanedTemp = await invoke('optimizer:clean', { target: 'temp' });
    expect(cleanedTemp).toEqual({ ok: true, freedBytes: 2048, removed: 1 });
    expect(fs.existsSync(oldFile)).toBe(false);
    expect(fs.existsSync(newFile)).toBe(true);

    const before = fs.readdirSync(wallpapersDir).filter((name) => /^wallpaper-\d+\.png$/.test(name));
    expect(before.length).toBeGreaterThanOrEqual(2);
    const cleanedApp = await invoke('optimizer:clean', { target: 'app' });
    expect(cleanedApp.ok).toBe(true);
    expect(cleanedApp.removed).toBe(before.length - 1);
    expect(cleanedApp.freedBytes).toBeGreaterThan(0);
    expect(fs.readdirSync(wallpapersDir).filter((name) => /^wallpaper-\d+\.png$/.test(name))).toHaveLength(1);

    await expect(invoke('optimizer:clean', { target: 'nope' })).resolves.toEqual({
      ok: false,
      message: 'Unknown clean-up target.',
    });
    await expect(
      invoke('optimizer:clean', { target: 'temp' }, { sender: {} }),
    ).resolves.toEqual({ ok: false, message: 'This request is not allowed.' });
  });

  it('creates a click-through Fake OLED overlay for the display and turns it off again', async () => {
    const before = MockBrowserWindow.instances.length;
    const on = await invoke('oled:set', { enabled: true, dim: 0.12, vignette: 0.3 });
    expect(on).toEqual({ ok: true, state: { active: true, dim: 0.12, vignette: 0.3 } });
    expect(MockBrowserWindow.instances).toHaveLength(before + 1);
    const overlay = MockBrowserWindow.instances.at(-1)!;
    expect(overlay.options).toMatchObject({
      width: 1920,
      height: 1080,
      frame: false,
      transparent: true,
      skipTaskbar: true,
      focusable: false,
      hasShadow: false,
    });
    expect(overlay.ignoreMouse).toBe(true);
    expect(overlay.isVisible()).toBe(true);
    expect(overlay.url.startsWith('data:text/html')).toBe(true);
    expect(decodeURIComponent(overlay.url)).toContain('rgba(0,0,0,0.12)');
    expect(decodeURIComponent(overlay.url)).toContain('rgba(0,0,0,0.3)');
    expect((overlay as unknown as Record<string, unknown>).alwaysOnTop).toEqual({
      alwaysOnTop: true,
      level: 'screen-saver',
    });
    await expect(invoke('oled:get')).resolves.toEqual({ active: true });

    const clamped = await invoke('oled:set', { enabled: true, dim: 99, vignette: -5 });
    expect(clamped.state).toEqual({ active: true, dim: 0.5, vignette: 0 });
    expect(overlay.destroyed).toBe(true);

    const off = await invoke('oled:set', { enabled: false });
    expect(off).toEqual({ ok: true, state: { active: false } });
    await expect(invoke('oled:get')).resolves.toEqual({ active: false });
    await expect(
      invoke('oled:set', { enabled: true }, { sender: {} }),
    ).resolves.toEqual({
      ok: false,
      message: 'This request is not allowed.',
      state: { active: false },
    });
  });

  // Keep this last: closing the main window clears the main sender for all later calls.
  it('stops a live desktop and quits when the main window closes on Linux', async () => {
    const liveResult = await invoke('wallpaper:apply', {
      mode: 'live',
      pngDataUrl,
      name: 'Before close',
      scene: {
        id: 'scene-close',
        name: 'Close',
        colors: ['#000000', '#111111', '#222222'],
        effects: {},
        image: null,
      },
    });
    expect(liveResult.ok).toBe(true);
    const liveWindow = MockBrowserWindow.instances.at(-1)!;
    expect(liveWindow.destroyed).toBe(false);
    const quitBefore = appMock.quitCalled;

    mainWindow.emit('closed');
    await new Promise<void>((resolve) => setImmediate(resolve));
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(liveWindow.destroyed).toBe(true);
    expect(appMock.quitCalled).toBeGreaterThan(quitBefore);
  });
});
