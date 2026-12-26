import { afterEach, describe, expect, it, vi } from 'vitest';
import { importImageFromUrl } from '../src/lib/files';
import { isAdmin } from '../src/lib/api';
import { isWallpaperEngineLink, resolveWallpaperEngineLink } from '../src/lib/wallpaperEngine';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('URL wallpaper importer', () => {
  it('rejects links that are not http or https', async () => {
    await expect(importImageFromUrl('ftp://example.com/a.png')).rejects.toThrow('http:// or https://');
    await expect(importImageFromUrl('not a link')).rejects.toThrow('http:// or https://');
    await expect(importImageFromUrl('')).rejects.toThrow('http:// or https://');
  });

  it('shows the error from the importer when the link is not an image', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'That link is not a supported image.' }), {
          status: 415,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    await expect(importImageFromUrl('https://example.com/page')).rejects.toThrow(
      'That link is not a supported image.',
    );
  });

  it('uses the worker importer with an encoded URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'That link is not a supported image.' }), {
        status: 415,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await importImageFromUrl('https://example.com/a b.png?x=1').catch(() => undefined);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('/api/import-image?url=');
    expect(url).toContain(encodeURIComponent(new URL('https://example.com/a b.png?x=1').toString()));
  });
});

describe('Wallpaper Engine links', () => {
  it('detects Workshop and picture links', () => {
    expect(
      isWallpaperEngineLink('https://steamcommunity.com/sharedfiles/filedetails/?id=1234567890'),
    ).toBe(true);
    expect(isWallpaperEngineLink('https://example.com/wall.png')).toBe(true);
    expect(isWallpaperEngineLink('https://example.com/page')).toBe(false);
    expect(isWallpaperEngineLink('wallpaper')).toBe(false);
  });

  it('reads the title and picture from the worker', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            title: 'Neon City',
            imageUrl: 'https://cdn.example.com/neon.jpg',
            workshopId: '1234567890',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );
    const link = await resolveWallpaperEngineLink(
      'https://steamcommunity.com/sharedfiles/filedetails/?id=1234567890',
    );
    expect(link).toEqual({
      title: 'Neon City',
      imageUrl: 'https://cdn.example.com/neon.jpg',
      workshopId: '1234567890',
    });
  });

  it('shows the worker error when no picture is found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'No preview picture was found on that page.' }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    await expect(
      resolveWallpaperEngineLink('https://example.com/page'),
    ).rejects.toThrow('No preview picture was found on that page.');
  });
});

describe('admin account', () => {
  it('marks miguelbazarny@gmail.com as an admin', () => {
    expect(isAdmin({ sub: 'google:1', email: 'miguelbazarny@gmail.com' })).toBe(true);
    expect(isAdmin({ sub: 'google:1', email: 'MiGuelBazarny@Gmail.com' })).toBe(true);
    expect(isAdmin({ sub: 'google:2', email: 'someone@example.com' })).toBe(false);
    expect(isAdmin({ sub: 'google:3' })).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });
});
