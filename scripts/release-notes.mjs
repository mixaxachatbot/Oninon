/**
 * Release notes builder.
 *
 * Usage: node scripts/release-notes.mjs <version> [previous-tag] [working|released]
 *
 * Prints one changelog list and a short status message for a GitHub Release:
 * - working:  short message shown while the release files are still uploading.
 * - released: full message shown after every file is attached. (default)
 * Both states use the "Working" heading.
 *
 * sync-readme.mjs imports buildChangelog from this file so the README version
 * history and the GitHub Release notes always show the same list.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function releaseUrlFor(version) {
  return `https://github.com/mixaxachatbot/backround-maker/releases/tag/v${version}`;
}

export function buildChangelog(previousTag) {
  if (!previousTag) return ['Small fixes and improvements.'];
  try {
    const output = execFileSync(
      'git',
      ['log', '--no-merges', '--pretty=format:%s', `${previousTag}..HEAD`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const seen = new Set();
    const subjects = [];
    for (const raw of output.split('\n')) {
      const subject = raw.trim().replace(/^[-*]\s+/, '');
      if (!subject || seen.has(subject)) continue;
      if (/^Update README for v/i.test(subject)) continue;
      seen.add(subject);
      subjects.push(subject.length > 120 ? `${subject.slice(0, 117)}...` : subject);
      if (subjects.length >= 12) break;
    }
    return subjects.length > 0 ? subjects : ['Small fixes and improvements.'];
  } catch {
    return ['Small fixes and improvements.'];
  }
}

export function statusMessage(version, status) {
  const tag = `v${version}`;
  const url = releaseUrlFor(version);
  if (status === 'working') {
    return {
      heading: '**Working**',
      message: `<!-- oninon-release-status: working -->\n\nUntil I release [${tag}](${url}) (soon) stay tuned or when released update Oninon either by downloading or auto updating in the app itself.`,
    };
  }
  return {
    heading: '**Working**',
    message: `<!-- oninon-release-status: released -->\n\nGet [${tag}](${url}) or auto update in Oninon.`,
  };
}

export function releaseBody(version, previousTag, status = 'released') {
  const bullets = buildChangelog(previousTag);
  const { heading, message } = statusMessage(version, status);
  return [heading, '', message, '', '## Changes', ...bullets.map((line) => `- ${line}`), ''].join(
    '\n',
  );
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isCli) {
  const version = String(process.argv[2] || '').replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    console.error('Usage: node scripts/release-notes.mjs <version> [previous-tag] [working|released]');
    process.exit(1);
  }
  const previousTag = String(process.argv[3] || '');
  const status = process.argv[4] === 'working' ? 'working' : 'released';
  process.stdout.write(releaseBody(version, previousTag, status));
}
