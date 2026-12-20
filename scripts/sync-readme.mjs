/**
 * Update README.md for a new release.
 *
 * Usage: node scripts/sync-readme.mjs <version> [previous-tag]
 *
 * Writes the current version line and adds the commits since the previous release to the
 * version history. The release workflow runs this after every release and commits README.md.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const version = String(process.argv[2] || '').replace(/^v/i, '');
const previousTag = String(process.argv[3] || '');
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('Usage: node scripts/sync-readme.mjs <version> [previous-tag]');
  process.exit(1);
}

const tag = `v${version}`;
const releaseUrl = `https://github.com/mixaxachatbot/backround-maker/releases/tag/${tag}`;
const readmePath = path.resolve('README.md');
const readme = fs.readFileSync(readmePath, 'utf8');

function markers(name) {
  return { start: `<!-- ${name}:start -->`, end: `<!-- ${name}:end -->` };
}

function getBlock(text, name) {
  const { start, end } = markers(name);
  const startAt = text.indexOf(start);
  const endAt = text.indexOf(end);
  if (startAt === -1 || endAt === -1 || endAt < startAt) {
    throw new Error(`README.md is missing the ${name} markers.`);
  }
  return text.slice(startAt + start.length, endAt).trim();
}

function setBlock(text, name, body) {
  const { start, end } = markers(name);
  const startAt = text.indexOf(start);
  const endAt = text.indexOf(end);
  if (startAt === -1 || endAt === -1 || endAt < startAt) {
    throw new Error(`README.md is missing the ${name} markers.`);
  }
  return `${text.slice(0, startAt + start.length)}\n${body}\n${text.slice(endAt)}`;
}

function commitSubjects() {
  if (!previousTag) return [];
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
    return subjects;
  } catch {
    return [];
  }
}

const subjects = commitSubjects();
const bullets = subjects.length > 0 ? subjects : ['Small fixes and improvements.'];

const currentLine = `**Current version:** \`${tag}\` · [See what is new in ${tag}](${releaseUrl})`;

let next = setBlock(readme, 'current-version', currentLine);

const date = new Date().toISOString().slice(0, 10);
const entry = [`- **${tag}** (${date})`, ...bullets.map((subject) => `  - ${subject}`)].join('\n');
const existing = getBlock(next, 'changelog');
const kept = existing
  ? existing
      .split(/\n(?=- \*\*v\d)/)
      .map((block) => block.trim())
      .filter((block) => block && !block.startsWith(`- **${tag}**`))
      .slice(0, 24)
  : [];
next = setBlock(next, 'changelog', [entry, ...kept].join('\n'));

if (next !== readme) {
  fs.writeFileSync(readmePath, next, 'utf8');
  console.log(`README.md updated for ${tag}.`);
} else {
  console.log(`README.md is already current for ${tag}.`);
}
