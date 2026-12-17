import { describe, expect, it } from 'vitest';
import {
  MAX_UPLOAD_BYTES,
  SUPPORTED_FORMATS_LABEL,
  formatBytes,
  formatRelativeDate,
  sanitizeFileName,
  validateUpload,
} from '../src/lib/files';

describe('upload validation', () => {
  it('accepts supported image types at a valid size', () => {
    expect(validateUpload({ name: 'photo.png', type: 'image/png', size: 1024 })).toEqual({
      ok: true,
      mime: 'image/png',
    });
    expect(validateUpload({ name: 'photo.JPG', type: 'image/jpeg', size: 1 })).toEqual({
      ok: true,
      mime: 'image/jpeg',
    });
    expect(validateUpload({ name: 'photo.webp', type: 'image/webp', size: 2048 }).ok).toBe(true);
    expect(validateUpload({ name: 'photo.avif', type: 'image/avif', size: 2048 }).ok).toBe(true);
    expect(validateUpload({ name: 'photo.bmp', type: 'image/bmp', size: 2048 }).ok).toBe(true);
    expect(validateUpload({ name: 'photo.gif', type: 'image/gif', size: 2048 }).ok).toBe(true);
  });

  it('accepts exactly the 25 MB limit and rejects anything larger', () => {
    expect(validateUpload({ name: 'big.png', type: 'image/png', size: MAX_UPLOAD_BYTES }).ok).toBe(
      true,
    );
    const tooBig = validateUpload({ name: 'big.png', type: 'image/png', size: MAX_UPLOAD_BYTES + 1 });
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) {
      expect(tooBig.error).toContain('big.png');
      expect(tooBig.error).toContain('25 MB');
    }
  });

  it('falls back to the file extension when the browser gives no useful MIME type', () => {
    expect(validateUpload({ name: 'Photo.JPEG', type: '', size: 10 })).toEqual({
      ok: true,
      mime: 'image/jpeg',
    });
    expect(validateUpload({ name: 'art.PNG', type: 'application/octet-stream', size: 10 })).toEqual({
      ok: true,
      mime: 'image/png',
    });
  });

  it('rejects unsupported, empty and unnamed files with helpful messages', () => {
    const unsupported = validateUpload({ name: 'virus.exe', type: 'application/x-msdownload', size: 10 });
    expect(unsupported.ok).toBe(false);
    if (!unsupported.ok) {
      expect(unsupported.error).toContain('virus.exe');
      expect(unsupported.error).toContain(SUPPORTED_FORMATS_LABEL);
    }

    const svg = validateUpload({ name: 'logo.svg', type: 'image/svg+xml', size: 10 });
    expect(svg.ok).toBe(false);

    const noExtension = validateUpload({ name: 'readme', type: 'text/plain', size: 10 });
    expect(noExtension.ok).toBe(false);

    const empty = validateUpload({ name: 'empty.png', type: 'image/png', size: 0 });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toContain('empty');

    const negative = validateUpload({ name: 'neg.png', type: 'image/png', size: -1 });
    expect(negative.ok).toBe(false);
    const nan = validateUpload({ name: 'nan.png', type: 'image/png', size: Number.NaN });
    expect(nan.ok).toBe(false);

    const unnamed = validateUpload({ name: '   ', type: 'text/plain', size: 10 });
    expect(unnamed.ok).toBe(false);
    if (!unnamed.ok) expect(unnamed.error).toContain('This file');
  });
});

describe('formatting helpers', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10240)).toBe('10 KB');
    expect(formatBytes(512 * 1024)).toBe('512 KB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
    expect(formatBytes(25 * 1024 * 1024)).toBe('25.0 MB');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 B');
  });

  it('formats relative dates', () => {
    const now = new Date();
    expect(formatRelativeDate(now.getTime())).toBe('Today');
    expect(formatRelativeDate(0)).toBe('Just now');
    expect(formatRelativeDate(-10)).toBe('Just now');
    expect(formatRelativeDate(Number.NaN)).toBe('Just now');
    expect(formatRelativeDate(now.getTime() + 86400000)).toBe('Today');

    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
    expect(formatRelativeDate(yesterday.getTime())).toBe('Yesterday');
    const threeDays = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 12);
    expect(formatRelativeDate(threeDays.getTime())).toBe('3 days ago');
    const tenDays = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 10, 12);
    const older = formatRelativeDate(tenDays.getTime());
    expect(older).not.toBe('Today');
    expect(older).not.toContain('days ago');
    expect(older.length).toBeGreaterThan(0);
  });

  it('makes scene names safe for file names on all platforms', () => {
    expect(sanitizeFileName('  My: "Cool" / Scene?  ')).toBe('My Cool Scene');
    expect(sanitizeFileName('a<b>c:d"e/f\\g|h?i*j')).toBe('a b c d e f g h i j');
    expect(sanitizeFileName('trailing dots...   ')).toBe('trailing dots');
    expect(sanitizeFileName('tab\there\nnewline')).toBe('tab here newline');
    expect(sanitizeFileName('')).toBe('wallpaper');
    expect(sanitizeFileName('...')).toBe('wallpaper');
    expect(sanitizeFileName('???', 'scene')).toBe('scene');
    expect(sanitizeFileName('x'.repeat(100))).toHaveLength(60);
    expect(sanitizeFileName(`  ${'y'.repeat(59)}   cut  `)).toBe('y'.repeat(59));
  });
});
