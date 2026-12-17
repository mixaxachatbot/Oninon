import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { FIRST_LAUNCH_MESSAGE, FIRST_LAUNCH_MARKER, announceFirstLaunch } = require(
  '../electron/firstLaunch.cjs',
);

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oninon-first-launch-test-'));

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('first launch greeting', () => {
  it('prints the exact oninon hello message', () => {
    expect(FIRST_LAUNCH_MESSAGE).toBe(
      'hello thank you for using oninon, your data is safe this is not a virus I am a 8 grade student who is failing class instead of focusing on class I code apps and virus for jokes in class so when I just sai virus dont click off cuz if you do bye to system 32 jk have a great time useing oninon',
    );
  });

  it('prints only on the first launch and saves a marker', () => {
    const userDataDir = path.join(root, 'first');
    const printed: string[] = [];

    expect(announceFirstLaunch(userDataDir, (message: string) => printed.push(message))).toBe(true);
    expect(printed).toEqual([FIRST_LAUNCH_MESSAGE]);
    const markerPath = path.join(userDataDir, FIRST_LAUNCH_MARKER);
    expect(fs.existsSync(markerPath)).toBe(true);
    const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
    expect(Number.isFinite(Date.parse(marker.firstLaunchAt))).toBe(true);

    expect(announceFirstLaunch(userDataDir, (message: string) => printed.push(message))).toBe(false);
    expect(printed).toEqual([FIRST_LAUNCH_MESSAGE]);
  });

  it('prints again when no marker exists and ignores an empty folder path', () => {
    const userDataDir = path.join(root, 'second');
    fs.mkdirSync(userDataDir, { recursive: true });
    const printed: string[] = [];

    expect(announceFirstLaunch(userDataDir, (message: string) => printed.push(message))).toBe(true);
    expect(printed).toEqual([FIRST_LAUNCH_MESSAGE]);
    expect(announceFirstLaunch('', (message: string) => printed.push(message))).toBe(false);
    expect(printed).toEqual([FIRST_LAUNCH_MESSAGE]);
  });
});
