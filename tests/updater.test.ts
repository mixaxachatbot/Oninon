import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const {
  assetKind,
  compareVersions,
  createUpdateController,
  downloadFile,
  fetchLatestRelease,
  installUpdate,
  isLoginLaunch,
  isReleaseReady,
  parseVersion,
  prepareUpdate,
  registerAutoStart,
  selectAsset,
} = require('../electron/updater.cjs');

const VERSION = '1.0.0';
const RELEASE_ASSETS = [
  'oninon-1.0.1-chromebook-amd64.deb',
  'oninon-1.0.1-chromebook-arm64.deb',
  'oninon-1.0.1-linux-amd64.deb',
  'oninon-1.0.1-linux-x86_64.AppImage',
  'oninon-1.0.1-mac-arm64.dmg',
  'oninon-1.0.1-mac-arm64.zip',
  'oninon-1.0.1-mac-x64.dmg',
  'oninon-1.0.1-mac-x64.zip',
  'oninon-1.0.1-win-x64.exe',
].map((name) => ({
  name,
  size: 12,
  browser_download_url: `https://github.com/mixaxachatbot/backround-maker/releases/download/v1.0.1/${name}`,
}));

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oninon-updater-test-'));

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const RELEASED_BODY = '**Working**\n\nGet [v1.0.1](https://example.test) or auto update in Oninon.';
const WORKING_BODY =
  '**Working**\n\nUntil I release [v1.0.1](https://example.test) (soon) stay tuned or when released update Oninon either by downloading or auto updating in the app itself.';

function releaseResponse(tag = 'v1.0.1', assets = RELEASE_ASSETS, body = RELEASED_BODY) {
  return new Response(JSON.stringify({ tag_name: tag, body, assets }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function binaryResponse(body = Buffer.from('new-oninon-build')) {
  return new Response(body, {
    status: 200,
    headers: { 'content-length': String(body.length) },
  });
}

function makeTempDir(name: string): string {
  const dir = path.join(root, `${name}-${Math.random().toString(36).slice(2)}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

describe('update version helpers', () => {
  it('parses and compares semantic versions with or without a v prefix', () => {
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('1.2')).toEqual([1, 2, 0]);
    expect(parseVersion('nonsense')).toBeNull();
    expect(compareVersions('1.0.1', '1.0.0')).toBe(1);
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.0.0', 'v1.0.10')).toBe(-1);
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1);
  });

  it('picks the correct release file for each platform', () => {
    expect(selectAsset(RELEASE_ASSETS, { platform: 'win32', arch: 'x64' })?.name).toBe(
      'oninon-1.0.1-win-x64.exe',
    );
    const withRar = [
      ...RELEASE_ASSETS,
      {
        name: 'oninon-1.0.1-win-x64.rar',
        size: 12,
        browser_download_url: 'https://example.test/oninon-1.0.1-win-x64.rar',
      },
    ];
    expect(selectAsset(withRar, { platform: 'win32', arch: 'x64' })?.name).toBe(
      'oninon-1.0.1-win-x64.rar',
    );
    expect(selectAsset(withRar, { platform: 'darwin', arch: 'arm64' })?.name).toBe(
      'oninon-1.0.1-mac-arm64.zip',
    );
    expect(selectAsset(RELEASE_ASSETS, { platform: 'darwin', arch: 'arm64' })?.name).toBe(
      'oninon-1.0.1-mac-arm64.zip',
    );
    expect(selectAsset(RELEASE_ASSETS, { platform: 'darwin', arch: 'x64' })?.name).toBe(
      'oninon-1.0.1-mac-x64.zip',
    );
    expect(selectAsset(RELEASE_ASSETS, { platform: 'linux', arch: 'x64' })?.name).toBe(
      'oninon-1.0.1-linux-x86_64.AppImage',
    );
    expect(selectAsset(RELEASE_ASSETS, { platform: 'linux', arch: 'amd64' })?.name).toBe(
      'oninon-1.0.1-linux-x86_64.AppImage',
    );
    expect(
      selectAsset(RELEASE_ASSETS, { platform: 'linux', arch: 'x64', chromeOS: true })?.name,
    ).toBe('oninon-1.0.1-chromebook-amd64.deb');
    expect(
      selectAsset(RELEASE_ASSETS, { platform: 'linux', arch: 'arm64', chromeOS: true })?.name,
    ).toBe('oninon-1.0.1-chromebook-arm64.deb');
    expect(selectAsset(RELEASE_ASSETS, { platform: 'linux', arch: 'arm64' })?.name).toBe(
      'oninon-1.0.1-chromebook-arm64.deb',
    );
    expect(selectAsset([], { platform: 'win32', arch: 'x64' })).toBeNull();
  });

  it('maps file names to installer kinds', () => {
    expect(assetKind('oninon-1.0.1-win-x64.rar')).toBe('rar');
    expect(assetKind('oninon-1.0.1-win-x64.exe')).toBe('nsis');
    expect(assetKind('oninon-1.0.1-mac-arm64.zip')).toBe('mac-zip');
    expect(assetKind('oninon-1.0.1-linux-x86_64.AppImage')).toBe('appimage');
    expect(assetKind('oninon-1.0.1-chromebook-amd64.deb')).toBe('deb');
    expect(assetKind('notes.txt')).toBeNull();
  });

  it('waits until a release is fully released before calling it ready', () => {
    expect(isReleaseReady({ body: WORKING_BODY })).toBe(false);
    expect(isReleaseReady({ body: RELEASED_BODY })).toBe(true);
    expect(isReleaseReady({ body: '<!-- oninon-release-status: working -->\n\nSoon.' })).toBe(false);
    expect(
      isReleaseReady({
        body: '<!-- oninon-release-status: released -->\n\nGet v1.0.1.',
      }),
    ).toBe(true);
    expect(isReleaseReady({ body: '' })).toBe(false);
    expect(isReleaseReady({ body: '**Working**\n\nStill building the files.' })).toBe(false);
    expect(isReleaseReady({ body: '**Working**\n\nGet [v1.0.1](https://example.test) or auto update in Oninon.' })).toBe(true);
    expect(isReleaseReady({ ready: false, body: RELEASED_BODY })).toBe(false);
    expect(isReleaseReady(null)).toBe(false);
  });
});

describe('update downloads', () => {
  it('reads the latest release and rejects bad answers', async () => {
    const fetchImpl = vi.fn(async (_url: string) => releaseResponse());
    const release = await fetchLatestRelease(fetchImpl);
    expect(release.tag_name).toBe('v1.0.1');
    expect(fetchImpl.mock.calls[0][0]).toContain('/releases/latest');
    expect(fetchImpl.mock.calls[0][0]).toContain('/repos/mixaxachatbot/Oninon/');

    await expect(
      fetchLatestRelease(async () => new Response('no', { status: 503 })),
    ).rejects.toThrow('503');
  });

  it('reads the public release page text to know when a release is still Working', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.startsWith('https://api.github.com/')) throw new TypeError('fetch failed');
      return {
        ok: true,
        status: 200,
        url: 'https://github.com/mixaxachatbot/Oninon/releases/tag/v1.0.13',
        text: async () => `<html><body>${WORKING_BODY}</body></html>`,
      };
    });
    const release = await fetchLatestRelease(fetchImpl as unknown as typeof fetch);
    expect(release.tag_name).toBe('v1.0.13');
    expect(isReleaseReady(release)).toBe(false);
  });

  it('treats a release page with empty or missing notes as not released yet', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.startsWith('https://api.github.com/')) throw new TypeError('fetch failed');
      return {
        ok: true,
        status: 200,
        url: 'https://github.com/mixaxachatbot/Oninon/releases/tag/v1.0.13',
        text: async () => '<html><body><h1>Oninon v1.0.13</h1></body></html>',
      };
    });
    const release = await fetchLatestRelease(fetchImpl as unknown as typeof fetch);
    expect(isReleaseReady(release)).toBe(false);
  });

  it('treats a release page with the released text as ready', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.startsWith('https://api.github.com/')) throw new TypeError('fetch failed');
      return {
        ok: true,
        status: 200,
        url: 'https://github.com/mixaxachatbot/Oninon/releases/tag/v1.0.13',
        text: async () => `<html><body>${RELEASED_BODY}</body></html>`,
      };
    });
    const release = await fetchLatestRelease(fetchImpl as unknown as typeof fetch);
    expect(isReleaseReady(release)).toBe(true);
  });

  it('falls back to the public release page when the GitHub API fails', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.startsWith('https://api.github.com/')) throw new TypeError('fetch failed');
      return {
        ok: true,
        status: 200,
        url: 'https://github.com/mixaxachatbot/Oninon/releases/tag/v1.0.12',
        text: async () => '',
      };
    });
    const release = await fetchLatestRelease(fetchImpl as unknown as typeof fetch);
    expect(release.tag_name).toBe('v1.0.12');
    expect(
      selectAsset(release.assets, { platform: 'win32', arch: 'x64' })?.browser_download_url,
    ).toBe('https://github.com/mixaxachatbot/Oninon/releases/download/v1.0.12/oninon-1.0.12-win-x64.rar');
    expect(fetchImpl.mock.calls[1][0]).toContain('backround-maker');
    expect(fetchImpl.mock.calls[2][0]).toBe('https://github.com/mixaxachatbot/Oninon/releases/latest');
  });

  it('downloads to disk and reports progress', async () => {
    const dir = makeTempDir('download');
    const target = path.join(dir, 'nested', 'oninon-1.0.1-win-x64.exe');
    const body = Buffer.alloc(4096, 7);
    const reports: Array<[number, number]> = [];
    await downloadFile('https://example.test/update.exe', target, {
      fetchImpl: async () => binaryResponse(body),
      onProgress: (received: number, total: number) => reports.push([received, total]),
    });
    expect(fs.readFileSync(target).equals(body)).toBe(true);
    expect(fs.existsSync(`${target}.part`)).toBe(false);
    expect(reports.at(-1)).toEqual([4096, 4096]);

    await expect(
      downloadFile('https://example.test/update.exe', `${target}.bad`, {
        fetchImpl: async () => new Response('missing', { status: 404 }),
      }),
    ).rejects.toThrow('404');
  });
});

describe('background update controller', () => {
  it('reports current when the installed version is the latest release', async () => {
    const states: Array<Record<string, unknown>> = [];
    const controller = createUpdateController({
      currentVersion: '1.0.1',
      platform: 'win32',
      arch: 'x64',
      userDataPath: makeTempDir('current'),
      fetchImpl: async () => releaseResponse('v1.0.1'),
      onStateChange: (state: Record<string, unknown>) => states.push(state),
    });
    const final = await controller.run();
    expect(final).toMatchObject({
      status: 'current',
      currentVersion: '1.0.1',
      latestVersion: '1.0.1',
      progress: 1,
    });
    expect(states.map((state) => state.status)).toContain('checking');
  });

  it('downloads a newer release, installs it silently and restarts', async () => {
    const dir = makeTempDir('update');
    const states: Array<Record<string, unknown>> = [];
    const installed: Array<Record<string, unknown>> = [];
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes('/releases/latest') ? releaseResponse('v1.0.1') : binaryResponse(),
    );
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'win32',
      arch: 'x64',
      userDataPath: dir,
      executablePath: 'C:\\Users\\test\\AppData\\Local\\Programs\\oninon\\oninon.exe',
      getRelaunch: () => true,
      fetchImpl,
      installImpl: async (options: Record<string, unknown>) => {
        installed.push(options);
        return { ok: true };
      },
      onStateChange: (state: Record<string, unknown>) => states.push(state),
    });
    const final = await controller.run();
    expect(final.status).toBe('installing');
    expect(final.progress).toBe(1);
    expect(final.latestVersion).toBe('1.0.1');
    expect([...new Set(states.map((state) => state.status))]).toEqual([
      'checking',
      'available',
      'downloading',
      'installing',
    ]);
    expect(final.status).toBe('installing');
    expect(installed).toHaveLength(1);
    expect(installed[0]).toMatchObject({
      kind: 'nsis',
      version: '1.0.1',
      relaunch: true,
      platform: 'win32',
      executablePath: 'C:\\Users\\test\\AppData\\Local\\Programs\\oninon\\oninon.exe',
    });
    expect(installed[0].filePath).toBe(path.join(dir, 'updates', 'oninon-1.0.1-win-x64.exe'));
    expect(fs.existsSync(installed[0].filePath as string)).toBe(true);
  });

  it('uses a cached download when the same update is tried again', async () => {
    const dir = makeTempDir('cache');
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('/releases/latest')) return releaseResponse('v1.0.1');
      return binaryResponse(Buffer.alloc(12));
    });
    const run = async () => {
      const controller = createUpdateController({
        currentVersion: VERSION,
        platform: 'win32',
        arch: 'x64',
        userDataPath: dir,
        fetchImpl,
        installImpl: async () => ({ ok: true }),
      });
      return controller.run();
    };
    await run();
    const downloadsAfterFirst = fetchImpl.mock.calls.filter(([url]) => !String(url).includes('/releases/latest')).length;
    await run();
    const downloadsAfterSecond = fetchImpl.mock.calls.filter(([url]) => !String(url).includes('/releases/latest')).length;
    expect(downloadsAfterFirst).toBe(1);
    expect(downloadsAfterSecond).toBe(1);
  });

  it('downloads the .rar archive instead of the .exe on Windows when both exist', async () => {
    const dir = makeTempDir('win-rar');
    const installed: Array<Record<string, unknown>> = [];
    const assets = [
      {
        name: 'oninon-1.0.1-win-x64.rar',
        size: 12,
        browser_download_url: 'https://example.test/oninon-1.0.1-win-x64.rar',
      },
      {
        name: 'oninon-1.0.1-win-x64.exe',
        size: 12,
        browser_download_url: 'https://example.test/oninon-1.0.1-win-x64.exe',
      },
    ];
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes('/releases/latest') ? releaseResponse('v1.0.1', assets) : binaryResponse(),
    );
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'win32',
      arch: 'x64',
      userDataPath: dir,
      fetchImpl,
      installImpl: async (options: Record<string, unknown>) => {
        installed.push(options);
        return { ok: true };
      },
    });
    const final = await controller.run();
    expect(final.status).toBe('installing');
    expect(installed[0]).toMatchObject({ kind: 'rar', version: '1.0.1' });
    expect(installed[0].filePath).toBe(path.join(dir, 'updates', 'oninon-1.0.1-win-x64.rar'));
    expect(fs.existsSync(installed[0].filePath as string)).toBe(true);
    const downloadUrl = fetchImpl.mock.calls.map(([url]) => String(url)).find((url) => !url.includes('/releases/latest'));
    expect(downloadUrl).toBe('https://example.test/oninon-1.0.1-win-x64.rar');
  });

  it('passes relaunch=false for the hidden login start', async () => {
    const dir = makeTempDir('hidden');
    const installed: Array<Record<string, unknown>> = [];
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'linux',
      arch: 'x64',
      userDataPath: dir,
      getRelaunch: () => false,
      fetchImpl: async (url: string) =>
        url.includes('/releases/latest') ? releaseResponse('v1.0.1') : binaryResponse(),
      installImpl: async (options: Record<string, unknown>) => {
        installed.push(options);
        return { ok: true };
      },
    });
    const final = await controller.run();
    expect(final.status).toBe('installing');
    expect(installed[0]).toMatchObject({ kind: 'appimage', relaunch: false });
  });

  it('does not update to a version that is still marked Working, then updates once it is released', async () => {
    const dir = makeTempDir('working');
    const states: Array<Record<string, unknown>> = [];
    let body = WORKING_BODY;
    const installed: Array<Record<string, unknown>> = [];
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes('/releases/latest') ? releaseResponse('v1.0.1', RELEASE_ASSETS, body) : binaryResponse(),
    );
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'win32',
      arch: 'x64',
      userDataPath: dir,
      fetchImpl,
      installImpl: async (options: Record<string, unknown>) => {
        installed.push(options);
        return { ok: true };
      },
      onStateChange: (state: Record<string, unknown>) => states.push(state),
    });

    const waiting = await controller.run();
    expect(waiting).toMatchObject({
      status: 'current',
      currentVersion: VERSION,
      latestVersion: '1.0.1',
      pendingRelease: true,
    });
    expect(waiting.message).toContain('not released yet');
    expect(installed).toHaveLength(0);
    expect(fetchImpl.mock.calls.every(([url]) => String(url).includes('/releases/latest'))).toBe(true);

    // A quiet re-check while it is still Working does not show the checking screen again.
    states.length = 0;
    const stillWaiting = await controller.run();
    expect(stillWaiting.status).toBe('current');
    expect(stillWaiting.pendingRelease).toBe(true);
    expect(states.some((state) => state.status === 'checking')).toBe(false);
    expect(installed).toHaveLength(0);

    body = RELEASED_BODY;
    const updated = await controller.run();
    expect(updated.status).toBe('installing');
    expect(updated.pendingRelease).toBe(false);
    expect(installed).toHaveLength(1);
    expect(installed[0]).toMatchObject({ kind: 'nsis', version: '1.0.1' });
  });

  it('does not block the app with an error when a quiet re-check cannot reach the server', async () => {
    const dir = makeTempDir('quiet-offline');
    let online = true;
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'win32',
      arch: 'x64',
      userDataPath: dir,
      fetchImpl: async () => {
        if (!online) throw new TypeError('fetch failed');
        return releaseResponse('v1.0.1', RELEASE_ASSETS, WORKING_BODY);
      },
      installImpl: async () => ({ ok: true }),
    });
    const waiting = await controller.run();
    expect(waiting.pendingRelease).toBe(true);
    online = false;
    const final = await controller.run();
    expect(final.status).toBe('current');
    expect(final.pendingRelease).toBe(true);
  });

  it('blocks with an error when the server is offline, then recovers on retry', async () => {
    const dir = makeTempDir('retry');
    let online = false;
    const states: Array<Record<string, unknown>> = [];
    const controller = createUpdateController({
      currentVersion: '1.0.1',
      platform: 'darwin',
      arch: 'arm64',
      userDataPath: dir,
      fetchImpl: async () => {
        if (!online) throw new TypeError('fetch failed');
        return releaseResponse('v1.0.1');
      },
      onStateChange: (state: Record<string, unknown>) => states.push(state),
    });
    const failed = await controller.run();
    expect(failed.status).toBe('error');
    expect(failed.message).toContain('Check your internet connection');
    expect(states.at(-1)?.status).toBe('error');

    online = true;
    const recovered = await controller.run();
    expect(recovered.status).toBe('current');
  });

  it('blocks with an error when the release has no file for this computer', async () => {
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'win32',
      arch: 'arm64',
      userDataPath: makeTempDir('no-asset'),
      fetchImpl: async () => releaseResponse('v1.0.1'),
    });
    const final = await controller.run();
    expect(final.status).toBe('error');
    expect(final.message).toContain('no update file for this computer');
  });

  it('reports an error when the installer fails', async () => {
    const dir = makeTempDir('install-fail');
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'darwin',
      arch: 'arm64',
      userDataPath: dir,
      fetchImpl: async (url: string) =>
        url.includes('/releases/latest') ? releaseResponse('v1.0.1') : binaryResponse(),
      installImpl: async () => {
        throw new Error('ditto failed');
      },
    });
    const final = await controller.run();
    expect(final.status).toBe('error');
    expect(final.message).toContain('downloaded, but it could not be installed');
    expect(final.message).toContain('ditto failed');
  });

  it('prepares an update in the background and installs it only on request', async () => {
    const dir = makeTempDir('background-ready');
    const states: Array<Record<string, unknown>> = [];
    const installed: Array<Record<string, unknown>> = [];
    const prepared: Array<Record<string, unknown>> = [];
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes('/releases/latest') ? releaseResponse('v1.0.1') : binaryResponse(),
    );
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'win32',
      arch: 'x64',
      userDataPath: dir,
      fetchImpl,
      prepareImpl: async (options: Record<string, unknown>) => {
        prepared.push(options);
        return { ready: true };
      },
      installImpl: async (options: Record<string, unknown>) => {
        installed.push(options);
        return { ok: true };
      },
      onStateChange: (state: Record<string, unknown>) => states.push(state),
    });

    const ready = await controller.check();
    expect(ready.status).toBe('ready');
    expect(ready.progress).toBe(1);
    expect(installed).toHaveLength(0);
    expect(prepared).toHaveLength(1);
    expect(controller.canInstallOnQuit()).toBe(true);
    expect([...new Set(states.map((state) => state.status))]).toEqual([
      'checking',
      'available',
      'downloading',
      'ready',
    ]);

    const restarted = await controller.install({ relaunch: true });
    expect(restarted.status).toBe('installing');
    expect(installed).toHaveLength(1);
    expect(installed[0]).toMatchObject({ kind: 'nsis', version: '1.0.1', relaunch: true });
    expect(installed[0].prepared).toEqual({ ready: true });
    expect(controller.canInstallOnQuit()).toBe(false);
  });

  it('installs a ready update on quit without relaunching', async () => {
    const dir = makeTempDir('background-quit');
    const installed: Array<Record<string, unknown>> = [];
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'darwin',
      arch: 'arm64',
      userDataPath: dir,
      fetchImpl: async (url: string) =>
        url.includes('/releases/latest') ? releaseResponse('v1.0.1') : binaryResponse(),
      prepareImpl: async () => ({ newApp: '/tmp/oninon.app' }),
      installImpl: async (options: Record<string, unknown>) => {
        installed.push(options);
        return { ok: true };
      },
    });
    expect(await controller.installOnQuit()).toBeNull();
    const ready = await controller.check();
    expect(ready.status).toBe('ready');
    expect(installed).toHaveLength(0);

    const final = await controller.installOnQuit();
    expect(final).toMatchObject({ status: 'installing', progress: 1 });
    expect(installed).toHaveLength(1);
    expect(installed[0]).toMatchObject({
      kind: 'mac-zip',
      relaunch: false,
      prepared: { newApp: '/tmp/oninon.app' },
    });
    expect(final.message).toContain('next time');
  });

  it('reports a prepare error but keeps the app usable', async () => {
    const controller = createUpdateController({
      currentVersion: VERSION,
      platform: 'darwin',
      arch: 'arm64',
      userDataPath: makeTempDir('background-prepare-fail'),
      fetchImpl: async (url: string) =>
        url.includes('/releases/latest') ? releaseResponse('v1.0.1') : binaryResponse(),
      prepareImpl: async () => {
        throw new Error('ditto failed');
      },
    });
    const final = await controller.check();
    expect(final.status).toBe('error');
    expect(final.message).toContain('could not be prepared');
    expect(final.message).toContain('ditto failed');
    expect(controller.canInstallOnQuit()).toBe(false);
  });

  it('unpacks a Windows .rar archive ahead of time', async () => {
    const dir = makeTempDir('prepare-rar');
    const filePath = path.join(dir, 'oninon-1.0.1-win-x64.rar');
    const prepared = await prepareUpdate({
      kind: 'rar',
      filePath,
      extractImpl: async (_file: string, target: string) => {
        fs.mkdirSync(target, { recursive: true });
        fs.writeFileSync(path.join(target, 'oninon.exe'), 'new-oninon');
        return target;
      },
    });
    expect(prepared.extractDir).toBe(`${filePath}.extracted`);
    expect(prepared.extractedExe).toBe(path.join(`${filePath}.extracted`, 'oninon.exe'));
  });

  it('does not touch the network when updates are disabled (dev and tests)', async () => {
    const fetchImpl = vi.fn();
    const controller = createUpdateController({
      enabled: false,
      currentVersion: VERSION,
      platform: 'win32',
      arch: 'x64',
      userDataPath: makeTempDir('disabled'),
      fetchImpl,
    });
    expect(controller.getState()).toMatchObject({ status: 'current', progress: 1 });
    await controller.run();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('Windows installer launch', () => {
  it('installs silently, then starts the installed app or falls back to the current exe', async () => {
    const spawnImpl = vi.fn(() => ({ unref: vi.fn() }));
    const result = await installUpdate({
      kind: 'nsis',
      filePath: 'C:\\Users\\me\\AppData\\Roaming\\oninon\\updates\\oninon-1.0.1-win-x64.exe',
      relaunch: true,
      executablePath: 'C:\\Users\\me\\AppData\\Local\\Temp\\abc123\\app\\oninon.exe',
      spawnImpl,
    });
    expect(result).toEqual({ ok: true });
    expect(spawnImpl).toHaveBeenCalledTimes(1);
    const [command, args, options] = spawnImpl.mock.calls[0] as unknown as [
      string,
      string[],
      Record<string, unknown>,
    ];
    expect(command).toBe('cmd.exe');
    expect(args.slice(0, 3)).toEqual(['/d', '/s', '/c']);
    const script = args[3];
    expect(script).toContain('ping -n 4 127.0.0.1 >nul & "C:\\Users\\me\\AppData\\Roaming\\oninon\\updates\\oninon-1.0.1-win-x64.exe" /S');
    expect(script).toContain(
      'if exist "%LOCALAPPDATA%\\Programs\\oninon\\oninon.exe" (start "" "%LOCALAPPDATA%\\Programs\\oninon\\oninon.exe") else (start "" "C:\\Users\\me\\AppData\\Local\\Temp\\abc123\\app\\oninon.exe")',
    );
    expect(options).toMatchObject({ detached: true, stdio: 'ignore', windowsHide: true });
  });

  it('does not start the app for the hidden login start', async () => {
    const spawnImpl = vi.fn(() => ({ unref: vi.fn() }));
    await installUpdate({
      kind: 'nsis',
      filePath: 'C:\\updates\\oninon-1.0.1-win-x64.exe',
      relaunch: false,
      executablePath: 'C:\\oninon\\oninon.exe',
      spawnImpl,
    });
    const script = (spawnImpl.mock.calls[0] as unknown as [string, string[]])[1][3];
    expect(script).toContain('/S');
    expect(script).not.toContain('start ""');
  });
});

describe('Windows .rar update install', () => {
  it('extracts the archive, copies the new files over the app folder and starts the app again', async () => {
    const dir = makeTempDir('rar-install');
    const filePath = path.join(dir, 'oninon-1.0.1-win-x64.rar');
    fs.writeFileSync(filePath, 'rar');
    const extractDir = `${filePath}.extracted`;
    const appDir = path.join(dir, 'app');
    const spawnImpl = vi.fn(() => ({ unref: vi.fn() }));
    const result = await installUpdate({
      kind: 'rar',
      filePath,
      relaunch: true,
      executablePath: path.join(appDir, 'oninon.exe'),
      spawnImpl,
      extractImpl: async (_file: string, target: string) => {
        fs.mkdirSync(target, { recursive: true });
        fs.writeFileSync(path.join(target, 'oninon.exe'), 'new-oninon');
        return target;
      },
    });
    expect(result).toEqual({ ok: true });
    expect(spawnImpl).toHaveBeenCalledTimes(1);
    const [command, args, options] = spawnImpl.mock.calls[0] as unknown as [
      string,
      string[],
      Record<string, unknown>,
    ];
    expect(command).toBe('cmd.exe');
    expect(args.slice(0, 3)).toEqual(['/d', '/s', '/c']);
    const script = args[3];
    expect(script).toContain('ping -n 4 127.0.0.1 >nul');
    expect(script).toContain(`robocopy "${extractDir}" "${appDir}" /E /IS`);
    expect(script).not.toContain('/MIR');
    expect(script).toContain(`start "" "${path.join(appDir, 'oninon.exe')}"`);
    expect(options).toMatchObject({ detached: true, stdio: 'ignore', windowsHide: true });
  });

  it('does not start the app for the hidden login start', async () => {
    const dir = makeTempDir('rar-hidden');
    const filePath = path.join(dir, 'oninon-1.0.1-win-x64.rar');
    const spawnImpl = vi.fn(() => ({ unref: vi.fn() }));
    await installUpdate({
      kind: 'rar',
      filePath,
      relaunch: false,
      executablePath: path.join(dir, 'app', 'oninon.exe'),
      spawnImpl,
      extractImpl: async (_file: string, target: string) => {
        fs.mkdirSync(target, { recursive: true });
        fs.writeFileSync(path.join(target, 'oninon.exe'), 'new-oninon');
        return target;
      },
    });
    const script = (spawnImpl.mock.calls[0] as unknown as [string, string[]])[1][3];
    expect(script).toContain('robocopy');
    expect(script).not.toContain('start ""');
  });

  it('fails when the extracted archive has no Oninon app', async () => {
    const dir = makeTempDir('rar-empty');
    const filePath = path.join(dir, 'oninon-1.0.1-win-x64.rar');
    await expect(
      installUpdate({
        kind: 'rar',
        filePath,
        relaunch: true,
        executablePath: path.join(dir, 'app', 'oninon.exe'),
        spawnImpl: vi.fn(() => ({ unref: vi.fn() })),
        extractImpl: async (_file: string, target: string) => {
          fs.mkdirSync(target, { recursive: true });
          return target;
        },
      }),
    ).rejects.toThrow('did not contain the Oninon app');
  });
});

describe('login auto-start', () => {
  it('writes a Linux autostart entry with --background-update', () => {
    const configHome = makeTempDir('xdg');
    const ok = registerAutoStart({
      platform: 'linux',
      execPath: '/opt/oninon/oninon',
      appImagePath: '/home/me/Applications/oninon.AppImage',
      configHome,
    });
    expect(ok).toBe(true);
    const file = path.join(configHome, 'autostart', 'oninon-update.desktop');
    const text = fs.readFileSync(file, 'utf8');
    expect(text).toContain('[Desktop Entry]');
    expect(text).toContain('Exec="/home/me/Applications/oninon.AppImage" --background-update');
    expect(text).toContain('X-GNOME-Autostart-enabled=true');
  });

  it('registers Windows login start with the background flag', () => {
    const setLoginItemSettings = vi.fn();
    expect(
      registerAutoStart({
        platform: 'win32',
        execPath: 'C:\\oninon\\oninon.exe',
        app: { setLoginItemSettings },
      }),
    ).toBe(true);
    expect(setLoginItemSettings).toHaveBeenCalledWith({
      openAtLogin: true,
      path: 'C:\\oninon\\oninon.exe',
      args: ['--background-update'],
    });
  });

  it('detects a login launch from the flag or from macOS login settings', () => {
    expect(isLoginLaunch(null, ['oninon.exe', '--background-update'])).toBe(true);
    expect(isLoginLaunch(null, ['oninon.exe'])).toBe(false);
    expect(
      isLoginLaunch(
        { getLoginItemSettings: () => ({ wasOpenedAtLogin: true }) },
        ['oninon'],
      ),
    ).toBe(true);
    expect(
      isLoginLaunch(
        { getLoginItemSettings: () => ({ wasOpenedAtLogin: false }) },
        ['oninon'],
      ),
    ).toBe(false);
  });
});
