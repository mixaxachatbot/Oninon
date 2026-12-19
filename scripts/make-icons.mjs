import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';
import png2icons from 'png2icons';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(root, 'build');
await fs.mkdir(buildDir, { recursive: true });

// One clean vector mark, shared by the app icon, README and installer artwork.
const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="base" x1="120" y1="80" x2="880" y2="960" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#222638"/>
      <stop offset="0.55" stop-color="#10131D"/>
      <stop offset="1" stop-color="#07090E"/>
    </linearGradient>
    <linearGradient id="tile" x1="150" y1="130" x2="890" y2="900" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#E5FF86"/>
      <stop offset="0.46" stop-color="#62F2CD"/>
      <stop offset="1" stop-color="#8B7BFF"/>
    </linearGradient>
    <radialGradient id="shine" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(300 240) rotate(45) scale(500 460)">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.42"/>
      <stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rim" x1="140" y1="140" x2="880" y2="880" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.55"/>
      <stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0.08"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0.22"/>
    </linearGradient>
  </defs>
  <rect x="48" y="48" width="928" height="928" rx="224" fill="url(#base)"/>
  <rect x="52" y="52" width="920" height="920" rx="220" fill="none" stroke="#FFFFFF" stroke-opacity="0.13" stroke-width="6"/>
  <rect x="142" y="170" width="740" height="740" rx="190" fill="#000000" opacity="0.38"/>
  <rect x="142" y="142" width="740" height="740" rx="190" fill="url(#tile)"/>
  <rect x="142" y="142" width="740" height="740" rx="190" fill="url(#shine)"/>
  <rect x="145" y="145" width="734" height="734" rx="187" fill="none" stroke="url(#rim)" stroke-width="6"/>
  <g transform="translate(142 142) scale(18.5)" fill="none" stroke="#0A0D10" stroke-linecap="round" stroke-linejoin="round">
    <path d="M7.5 24.5C11.4 16.4 16.1 14.7 20.5 20.1C24.3 24.7 27.3 25.6 32.5 16.6" stroke-width="3.3"/>
    <path d="M9.5 30.1C13.3 25.1 17.4 24.3 21.2 27.5C24.7 30.4 28.2 29.3 31.2 25" stroke-opacity="0.34" stroke-width="2.1"/>
  </g>
    <path d="M29.4 7.8Q29.8 10.5 32.7 11.1Q29.8 11.7 29.4 14.4Q29 11.7 26.1 11.1Q29 10.5 29.4 7.8Z" transform="translate(142 142) scale(18.5)" fill="#0A0D10" />
</svg>
`;

await fs.writeFile(path.join(buildDir, 'icon.svg'), svg.trimStart(), 'utf8');

const sizes = [1024, 512, 256, 128, 64, 48, 32, 24, 16];
const pngBuffers = new Map();
for (const size of sizes) {
  const buffer = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
  pngBuffers.set(size, buffer);
}

await fs.writeFile(path.join(buildDir, 'icon.png'), pngBuffers.get(1024));
const ico = await pngToIco([16, 24, 32, 48, 64, 128, 256].map((size) => pngBuffers.get(size)));
await fs.writeFile(path.join(buildDir, 'icon.ico'), ico);

const icns = png2icons.createICNS(pngBuffers.get(1024), png2icons.BICUBIC, 0);
if (!icns) throw new Error('Could not create icon.icns');
await fs.writeFile(path.join(buildDir, 'icon.icns'), icns);

// A compact copy for documentation and quick previews.
await fs.writeFile(path.join(buildDir, 'icon-256.png'), pngBuffers.get(256));

// Web app icons used by the hosted browser version (PWA manifest).
const publicIconsDir = path.join(root, 'public', 'icons');
await fs.mkdir(publicIconsDir, { recursive: true });
await fs.writeFile(
  path.join(publicIconsDir, 'icon-192.png'),
  await sharp(Buffer.from(svg)).resize(192, 192).png().toBuffer(),
);
await fs.writeFile(path.join(publicIconsDir, 'icon-512.png'), pngBuffers.get(512));
const maskable = await sharp({
  create: { width: 512, height: 512, channels: 4, background: '#0b0e17' },
})
  .composite([{ input: pngBuffers.get(512) }])
  .png()
  .toBuffer();
await fs.writeFile(path.join(publicIconsDir, 'icon-maskable-512.png'), maskable);

console.log(
  'Created build/icon.png, build/icon.ico, build/icon.icns, build/icon.svg and public/icons/*',
);
