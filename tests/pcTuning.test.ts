import { describe, expect, it } from 'vitest';
import {
  ADDONS,
  ADDON_PLATFORMS,
  addonIds,
  addonsForPlatform,
  platformName,
} from '../src/lib/pcTuning';
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  MONITOR_TYPES,
  aspectLabel,
  computePpi,
  oledFilter,
  pixelPitchMm,
  sanitizeProfile,
  sanitizeSettings,
  tuneFakeOled,
} from '../src/lib/fakeOled';

describe('add-ons catalog', () => {
  it('covers Windows, Linux and macOS with taskbar or dock add-ons on each', () => {
    expect(ADDONS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(addonIds()).size).toBe(ADDONS.length);
    for (const platform of ADDON_PLATFORMS) {
      const list = addonsForPlatform(platform.id);
      expect(list.length).toBeGreaterThanOrEqual(3);
      expect(list.some((addon) => addon.group === 'Taskbar & Dock')).toBe(true);
      expect(list.some((addon) => addon.group === 'Look')).toBe(true);
      expect(list.some((addon) => addon.group === 'Speed')).toBe(true);
    }
    expect(platformName('win32')).toBe('Windows');
    expect(platformName('darwin')).toBe('macOS');
    expect(platformName('linux')).toBe('Linux');
  });

  it('has matching ids for the desktop back ends and useful scripts', () => {
    for (const id of [
      'win-taskbar-transparent',
      'win-taskbar-end-task',
      'win-transparency',
      'win-dark-mode',
      'win-show-extensions',
      'win-animations',
      'linux-transparent-panel',
      'linux-autohide-dock',
      'linux-dark-style',
      'linux-animations',
      'mac-dock-autohide',
      'mac-menubar-autohide',
      'mac-always-show-scrollbars',
      'mac-faster-windows',
    ]) {
      expect(addonIds()).toContain(id);
    }

    const transparent = ADDONS.find((addon) => addon.id === 'win-taskbar-transparent')!;
    expect(transparent.script(true)).toContain('"UseOLEDTaskbarTransparency"=dword:00000001');
    expect(transparent.script(false)).toContain('"UseOLEDTaskbarTransparency"=dword:00000000');
    expect(transparent.scriptName.endsWith('.reg')).toBe(true);

    const dock = ADDONS.find((addon) => addon.id === 'mac-dock-autohide')!;
    expect(dock.script(true)).toContain('defaults write com.apple.dock autohide -bool true');
    expect(dock.script(true)).toContain('killall Dock');
    expect(dock.script(false)).toContain('defaults write com.apple.dock autohide -bool false');

    const scrollbars = ADDONS.find((addon) => addon.id === 'mac-always-show-scrollbars')!;
    expect(scrollbars.script(true)).toContain('AppleShowScrollBars -string "Always"');
    expect(scrollbars.script(false)).toContain('AppleShowScrollBars -string "Automatic"');

    const panel = ADDONS.find((addon) => addon.id === 'linux-transparent-panel')!;
    expect(panel.script(true)).toContain('background-opacity 0.45');
    expect(panel.script(false)).toContain('background-opacity 1.0');
    expect(panel.script(true).startsWith('#!/bin/sh')).toBe(true);
  });
});

describe('Fake OLED tuning', () => {
  it('computes pixel density, pixel pitch and aspect labels', () => {
    expect(computePpi(1920, 1080, 24)).toBe(91.8);
    expect(computePpi(3840, 2160, 27)).toBe(163.2);
    expect(computePpi(0, 1080, 24)).toBe(0);
    expect(pixelPitchMm(100)).toBe(0.254);
    expect(aspectLabel(1920, 1080)).toBe('16:9');
    expect(aspectLabel(2560, 1600)).toBe('16:10');
    expect(aspectLabel(3440, 1440)).toBe('21:9');
  });

  it('gives deeper tuning for stronger settings and lighter tuning for OLED panels', () => {
    const profile = { ...DEFAULT_PROFILE, type: 'ips' as const, width: 2560, height: 1440, diagonal: 27 };
    const subtle = tuneFakeOled(profile, 'subtle');
    const balanced = tuneFakeOled(profile, 'balanced');
    const deep = tuneFakeOled(profile, 'deep');
    expect(subtle.dim).toBeLessThan(balanced.dim);
    expect(balanced.dim).toBeLessThan(deep.dim);
    expect(subtle.vignette).toBeLessThan(deep.vignette);
    expect(subtle.contrast).toBeLessThanOrEqual(balanced.contrast);
    expect(deep.contrast).toBeLessThanOrEqual(1.32);
    expect(deep.dim).toBeLessThanOrEqual(0.4);

    const oled = tuneFakeOled({ ...profile, type: 'oled' }, 'balanced');
    const tn = tuneFakeOled({ ...profile, type: 'tn' }, 'balanced');
    expect(oled.dim).toBeLessThan(balanced.dim);
    expect(tn.dim).toBeGreaterThan(balanced.dim);
  });

  it('dims high-density screens less and formats the wallpaper filter', () => {
    const low = tuneFakeOled({ ...DEFAULT_PROFILE, width: 1920, height: 1080, diagonal: 27 }, 'balanced');
    const high = tuneFakeOled({ ...DEFAULT_PROFILE, width: 3840, height: 2160, diagonal: 27 }, 'balanced');
    expect(high.ppi).toBeGreaterThan(150);
    expect(high.dim).toBeLessThan(low.dim);
    expect(oledFilter(low)).toBe(
      `contrast(${low.contrast}) saturate(${low.saturation}) brightness(${low.brightness})`,
    );
  });

  it('cleans saved settings and unknown monitor types', () => {
    expect(MONITOR_TYPES.map((entry) => entry.id)).toContain('ips');
    expect(sanitizeProfile({ type: 'crt', name: 42, width: 999999, height: -5, diagonal: 999 })).toEqual({
      type: 'ips',
      name: '',
      width: 15360,
      height: 320,
      diagonal: 120,
    });
    expect(sanitizeSettings({ enabled: 'yes', strength: 'mega', profile: null })).toEqual({
      enabled: false,
      strength: DEFAULT_SETTINGS.strength,
      profile: DEFAULT_PROFILE,
    });
    expect(sanitizeSettings({ enabled: true, strength: 'deep', profile: { type: 'va' } })).toMatchObject({
      enabled: true,
      strength: 'deep',
      profile: { type: 'va' },
    });
  });
});
