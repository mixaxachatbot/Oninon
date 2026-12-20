/**
 * Copy the version from package.json into the Rust/Tauri project so the installers,
 * app bundles and Cargo metadata use the same release version.
 *
 * Usage: node scripts/sync-rust-version.mjs
 */
import fs from 'node:fs';

const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`package.json has an invalid version: ${version}`);
  process.exit(1);
}

const confPath = 'src-tauri/tauri.conf.json';
const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'));
conf.version = version;
fs.writeFileSync(confPath, `${JSON.stringify(conf, null, 2)}\n`);

const cargoPath = 'src-tauri/Cargo.toml';
const cargo = fs.readFileSync(cargoPath, 'utf8').replace(/^version = "[^"]+"/m, `version = "${version}"`);
fs.writeFileSync(cargoPath, cargo);

// Keep Cargo.lock in step with the package version that CI just changed.
const lockPath = 'src-tauri/Cargo.lock';
if (fs.existsSync(lockPath)) {
  const lock = fs
    .readFileSync(lockPath, 'utf8')
    .replace(/(name = "oninon-rust"\nversion = ")[^"]+(")/, `$1${version}$2`);
  fs.writeFileSync(lockPath, lock);
}

console.log(`Rust project version set to ${version}.`);
