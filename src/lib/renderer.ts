import type { Scene } from '../types';
import { drawStyleScene } from './backdrops';
import { clamp, clamp01, lighten, mix, rgba } from './color';
import { mulberry32, toSeed } from './random';

export type SceneImageMap = Record<string, HTMLImageElement | undefined>;

const TAU = Math.PI * 2;
const MAX_DEVICE_PIXELS = 3840 * 2160;

let noiseCanvas: HTMLCanvasElement | null = null;
let paperCanvas: HTMLCanvasElement | null = null;

function isDrawable(image: HTMLImageElement | undefined): image is HTMLImageElement {
  return Boolean(image && image.naturalWidth > 0 && image.naturalHeight > 0);
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
  images: SceneImageMap,
): boolean {
  const [base, mid, accent] = scene.colors;
  const radians = (clamp(scene.angle, 0, 360) * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2 || 1;
  const cx = w / 2;
  const cy = h / 2;
  const gradient = ctx.createLinearGradient(
    cx - dx * half,
    cy - dy * half,
    cx + dx * half,
    cy + dy * half,
  );
  gradient.addColorStop(0, base);
  gradient.addColorStop(0.52, mid);
  gradient.addColorStop(1, accent);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  const image = scene.image ? images[scene.image.assetId] : undefined;
  if (!scene.image || !isDrawable(image)) return false;

  const { fit, dim, blur } = scene.image;
  const imageAspect = image.naturalWidth / image.naturalHeight;
  const canvasAspect = w / h;
  let drawWidth: number;
  let drawHeight: number;
  const cover = fit === 'cover';
  if (cover === imageAspect > canvasAspect) {
    drawHeight = h;
    drawWidth = h * imageAspect;
  } else {
    drawWidth = w;
    drawHeight = w / imageAspect;
  }

  const blurPx = clamp(blur, 0, 24) * (h / 1080);
  ctx.save();
  if (blurPx > 0.05) {
    const margin = Math.min(0.32, (blurPx * 2.6) / Math.max(1, Math.min(drawWidth, drawHeight)));
    drawWidth *= 1 + margin * 2;
    drawHeight *= 1 + margin * 2;
    ctx.filter = `blur(${blurPx.toFixed(2)}px)`;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, cx - drawWidth / 2, cy - drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();

  if (dim > 0.001) {
    ctx.fillStyle = `rgba(3,5,12,${clamp(dim, 0, 0.85).toFixed(4)})`;
    ctx.fillRect(0, 0, w, h);
  }
  return true;
}

function drawAmbient(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
  t: number,
  hasImage: boolean,
): void {
  const [, mid, accent] = scene.colors;
  const strength = hasImage ? 0.5 : 1;
  const reach = Math.max(w, h);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let index = 0; index < 2; index += 1) {
    const px = w * (0.28 + index * 0.44 + Math.sin(t * 0.07 + index * 2.1) * 0.1);
    const py = h * (0.3 + index * 0.3 + Math.cos(t * 0.06 + index * 1.3) * 0.12);
    const radius = reach * (0.48 + index * 0.08);
    const color = index === 0 ? accent : mid;
    const glow = ctx.createRadialGradient(px, py, 0, px, py, radius);
    glow.addColorStop(0, rgba(color, 0.09 * strength));
    glow.addColorStop(0.52, rgba(color, 0.03 * strength));
    glow.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawOrbs(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
  t: number,
): void {
  const effect = scene.effects.orbs;
  if (!effect.enabled) return;
  const [base, mid, accent] = scene.colors;
  const count = clamp(Math.round(effect.count), 1, 12);
  const seed = toSeed(scene.seed, 1);
  const random = mulberry32(seed * 7919 + 17);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let index = 0; index < count; index += 1) {
    const rx = random();
    const ry = random();
    const rs = random();
    const rPhase = random() * TAU;
    const speedX = 0.55 + random() * 0.8;
    const speedY = 0.55 + random() * 0.8;
    const colorRoll = random();
    const pulse = random() * TAU;

    const x = w * (0.06 + rx * 0.88 + Math.sin(t * 0.15 * speedX + rPhase) * 0.09);
    const y = h * (0.08 + ry * 0.84 + Math.cos(t * 0.12 * speedY + rPhase * 1.4) * 0.08);
    const radius =
      h *
      (0.14 + 0.22 * rs) *
      clamp(effect.size, 0.3, 1.8) *
      (0.86 + 0.14 * Math.sin(t * 0.21 + pulse));

    const color =
      colorRoll < 0.52 ? accent : colorRoll < 0.82 ? mid : mix(accent, '#ffffff', 0.22);
    const alpha = clamp(
      effect.opacity * (0.5 + 0.22 * Math.sin(t * 0.28 + pulse)) * 0.72,
      0.02,
      0.58,
    );
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, rgba(lighten(color, 0.1), alpha * 0.9));
    glow.addColorStop(0.36, rgba(color, alpha * 0.58));
    glow.addColorStop(0.72, rgba(mix(color, base, 0.35), alpha * 0.2));
    glow.addColorStop(1, rgba(base, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawWaves(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
  t: number,
): void {
  const effect = scene.effects.waves;
  if (!effect.enabled) return;
  const [base, mid, accent] = scene.colors;
  const intensity = clamp(effect.intensity, 0, 1);
  const opacity = clamp(effect.opacity, 0, 1);
  const layers = 4;
  const colors = [
    lighten(accent, 0.18),
    mix(accent, mid, 0.45),
    accent,
    mix(mid, base, 0.15),
  ];
  const padX = w * 0.03;
  const segments = Math.max(48, Math.min(160, Math.round(w / 12)));
  const ampBase = h * (0.022 + 0.06 * intensity);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let layer = 0; layer < layers; layer += 1) {
    const phase = layer * 1.7 + 0.6;
    const baseY = h * (0.25 + layer * 0.115);
    const amp = ampBase * (0.8 + 0.18 * layer);
    const thickness = h * (0.052 + 0.078 * intensity) * (1 - layer * 0.08);
    const drift = Math.sin(t * 0.17 + layer * 1.1) * h * 0.035;
    const topY = (x: number): number => {
      const u = x / w;
      return (
        baseY +
        drift +
        Math.sin(u * TAU * (1.05 + layer * 0.22) + t * (0.32 + layer * 0.035) + phase) * amp +
        Math.sin(u * TAU * (2.2 + layer * 0.28) - t * 0.21 + phase * 1.7) *
          amp *
          0.3 *
          intensity
      );
    };
    const bottomY = (x: number): number => {
      const u = x / w;
      const swell =
        thickness *
        (0.48 + 0.52 * Math.sin(u * TAU * 1.05 + t * 0.23 + layer * 1.9 + phase));
      return topY(x) + Math.max(thickness * 0.14, swell);
    };

    ctx.beginPath();
    for (let step = 0; step <= segments; step += 1) {
      const x = -padX + ((w + padX * 2) * step) / segments;
      const y = topY(x);
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let step = segments; step >= 0; step -= 1) {
      const x = -padX + ((w + padX * 2) * step) / segments;
      ctx.lineTo(x, bottomY(x));
    }
    ctx.closePath();

    const color = colors[layer % colors.length];
    const alpha = clamp(opacity * (0.34 - layer * 0.045), 0, 1);
    const fill = ctx.createLinearGradient(0, 0, w, 0);
    fill.addColorStop(0, rgba(color, 0));
    fill.addColorStop(0.16, rgba(color, alpha * 0.55));
    fill.addColorStop(0.44, rgba(color, alpha));
    fill.addColorStop(0.62, rgba(lighten(color, 0.14), alpha * 1.12));
    fill.addColorStop(0.84, rgba(color, alpha * 0.6));
    fill.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.beginPath();
    for (let step = 0; step <= segments; step += 1) {
      const x = -padX + ((w + padX * 2) * step) / segments;
      const y = topY(x);
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rgba(lighten(color, 0.38), opacity * 0.28);
    ctx.lineWidth = Math.max(1, h * 0.0014);
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
  t: number,
): void {
  const effect = scene.effects.grid;
  if (!effect.enabled) return;
  const [, , accent] = scene.colors;
  const horizon = clamp(effect.horizon, 0.2, 0.85);
  const opacity = clamp01(effect.opacity);
  const glow = clamp01(effect.glow);
  const floorHeight = h * (1 - horizon);
  const yH = h * horizon;
  if (floorHeight <= 1) return;
  const lineColor = lighten(mix(accent, '#f0c79a', 0.22), 0.1);
  const scale = h / 1080;

  // Darken the floor so the neon lines stay readable on bright backdrops.
  const floor = ctx.createLinearGradient(0, yH, 0, h);
  floor.addColorStop(0, 'rgba(4,3,14,0)');
  floor.addColorStop(0.16, `rgba(4,3,14,${(0.32 * opacity).toFixed(4)})`);
  floor.addColorStop(1, `rgba(4,3,14,${(0.64 * opacity).toFixed(4)})`);
  ctx.fillStyle = floor;
  ctx.fillRect(0, yH, w, floorHeight);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Soft horizon bloom.
  ctx.save();
  ctx.translate(w / 2, yH);
  ctx.scale(1, 0.16);
  const bloomRadius = w * 0.62;
  const bloom = ctx.createRadialGradient(0, 0, 0, 0, 0, bloomRadius);
  bloom.addColorStop(0, rgba(lighten(accent, 0.16), 0.26 * glow * opacity));
  bloom.addColorStop(0.45, rgba(accent, 0.1 * glow * opacity));
  bloom.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = bloom;
  ctx.fillRect(-bloomRadius, -bloomRadius, bloomRadius * 2, bloomRadius * 2);
  ctx.restore();

  // Fan lines that meet at the vanishing point.
  const fan = ctx.createLinearGradient(0, yH, 0, h);
  fan.addColorStop(0, rgba(lineColor, 0));
  fan.addColorStop(0.18, rgba(lineColor, opacity * 0.24));
  fan.addColorStop(0.62, rgba(lineColor, opacity * 0.6));
  fan.addColorStop(1, rgba(lineColor, opacity * 0.82));

  const drawFanPath = (): void => {
    const lines = 16;
    for (let index = 0; index <= lines; index += 1) {
      const bottomX = w * (-1 + (3 * index) / lines);
      ctx.moveTo(w * 0.5, yH);
      ctx.lineTo(bottomX, h);
    }
    ctx.moveTo(0, yH);
    ctx.lineTo(w, yH);
  };

  ctx.save();
  ctx.lineCap = 'round';
  if (glow > 0.02) {
    ctx.shadowColor = rgba(lineColor, 0.55 * glow * opacity);
    ctx.shadowBlur = 9 * glow * scale;
  }
  ctx.strokeStyle = fan;
  ctx.lineWidth = Math.max(1, 1.25 * scale);
  ctx.beginPath();
  drawFanPath();
  ctx.stroke();
  ctx.restore();

  // Horizontal lines travel toward the viewer.
  const rows = 17;
  const flow = (t * 0.105) % 1;
  for (let row = 0; row < rows; row += 1) {
    const phase = (row / rows + flow) % 1;
    const y = yH + floorHeight * Math.pow(phase, 2.55);
    const fade = phase > 0.9 ? (1 - phase) / 0.1 : 1;
    const alpha = opacity * (0.12 + 0.62 * phase) * fade;
    if (alpha <= 0.006) continue;
    ctx.save();
    if (glow > 0.02) {
      ctx.shadowColor = rgba(lineColor, 0.4 * glow * opacity);
      ctx.shadowBlur = 5 * glow * scale * (0.4 + phase);
    }
    ctx.strokeStyle = rgba(lighten(lineColor, 0.08), alpha);
    ctx.lineWidth = Math.max(0.8, (0.6 + phase * 1.7) * scale);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
  t: number,
): void {
  const effect = scene.effects.particles;
  if (!effect.enabled) return;
  const [, mid, accent] = scene.colors;
  const count = clamp(Math.round(effect.count), 10, 280);
  const seed = toSeed(scene.seed, 1);
  const random = mulberry32(seed * 104729 + 7);
  const topZone = scene.effects.grid.enabled
    ? clamp(scene.effects.grid.horizon - 0.015, 0.15, 0.95)
    : 1;
  const wrap = (value: number): number => ((value % 1) + 1) % 1;
  const white = '#ffffff';
  const softAccent = lighten(accent, 0.24);
  const softMid = lighten(mid, 0.32);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let index = 0; index < count; index += 1) {
    const baseX = random();
    const baseY = random();
    const sizeRoll = random();
    const phase = random() * TAU;
    const twinkleSpeed = 0.6 + random() * 1.7;
    const drift = 0.3 + random() * 0.8;
    const colorRoll = random();
    const slant = (random() - 0.5) * 0.7;

    const x = wrap(baseX + t * 0.006 * drift * slant) * w;
    const localY = wrap(baseY - (t * 0.012 * drift) / Math.max(0.15, topZone));
    const y = localY * topZone * h;
    const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * twinkleSpeed + phase));
    const radius = Math.max(0.55, h * (0.0008 + 0.0024 * sizeRoll * effect.size));
    const color = colorRoll < 0.62 ? white : colorRoll < 0.86 ? softAccent : softMid;
    const alpha = clamp01(effect.opacity * twinkle * (0.55 + 0.45 * sizeRoll));

    ctx.fillStyle = rgba(color, alpha);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();

    if (sizeRoll > 0.86) {
      const haloRadius = radius * 4;
      const halo = ctx.createRadialGradient(x, y, 0, x, y, haloRadius);
      halo.addColorStop(0, rgba(color, alpha * 0.2));
      halo.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, haloRadius, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * A fixed paper-like texture: soft cloudy washes, fine fibres and tiny flecks. Drawn over
 * every scene with soft-light so gradients look printed or painted, not plastic.
 */
function getPaperCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (paperCanvas) return paperCanvas;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const random = mulberry32(0x51a7e2c3);
  // Base mid grey keeps soft-light neutral.
  context.fillStyle = '#808080';
  context.fillRect(0, 0, 512, 512);
  // Cloudy washes, like watercolour on rough paper.
  for (let index = 0; index < 46; index += 1) {
    const x = random() * 512;
    const y = random() * 512;
    const radius = 30 + random() * 150;
    const shade = random() < 0.5 ? 255 : 0;
    const wash = context.createRadialGradient(x, y, 0, x, y, radius);
    wash.addColorStop(0, `rgba(${shade},${shade},${shade},${(0.05 + random() * 0.07).toFixed(3)})`);
    wash.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
    context.fillStyle = wash;
    context.fillRect(0, 0, 512, 512);
  }
  // Fine paper fibres, mostly horizontal with a few vertical ones.
  for (let index = 0; index < 520; index += 1) {
    const horizontal = random() < 0.72;
    const length = 8 + random() * 46;
    const x = random() * 512;
    const y = random() * 512;
    const light = random() < 0.5;
    context.fillStyle = light
      ? `rgba(255,255,255,${(0.05 + random() * 0.09).toFixed(3)})`
      : `rgba(0,0,0,${(0.04 + random() * 0.08).toFixed(3)})`;
    if (horizontal) context.fillRect(x, y, length, 1);
    else context.fillRect(x, y, 1, length * 0.6);
  }
  // Small dark flecks found in recycled paper.
  for (let index = 0; index < 260; index += 1) {
    const x = random() * 512;
    const y = random() * 512;
    const size = 1 + random() * 2.2;
    context.fillStyle = `rgba(20,16,12,${(0.08 + random() * 0.16).toFixed(3)})`;
    context.beginPath();
    context.arc(x, y, size, 0, TAU);
    context.fill();
  }
  paperCanvas = canvas;
  return canvas;
}

function drawPaper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  const paper = getPaperCanvas();
  if (!paper) return;
  const pattern = ctx.createPattern(paper, 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);
  // A faint warm wash ties the colours together like aged print.
  const warmth = ctx.createLinearGradient(0, 0, w, h);
  warmth.addColorStop(0, 'rgba(255,236,206,0.10)');
  warmth.addColorStop(0.5, 'rgba(128,128,128,0)');
  warmth.addColorStop(1, 'rgba(20,28,44,0.10)');
  ctx.fillStyle = warmth;
  ctx.globalAlpha = 1;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawVignette(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
): void {
  const strength = clamp(scene.vignette, 0, 1);
  if (strength <= 0.002) return;
  const cx = w / 2;
  const cy = h / 2;
  const inner = Math.min(w, h) * 0.34;
  const outer = Math.hypot(w, h) * 0.62;
  const vignette = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(0.62, `rgba(0,0,0,${(strength * 0.26).toFixed(4)})`);
  vignette.addColorStop(1, `rgba(0,0,0,${(strength * 0.82).toFixed(4)})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}

function getNoiseCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (noiseCanvas) return noiseCanvas;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const pixels = context.createImageData(256, 256);
  const random = mulberry32(0x51ed270b);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const value = Math.floor(random() * 256);
    pixels.data[index] = value;
    pixels.data[index + 1] = value;
    pixels.data[index + 2] = value;
    pixels.data[index + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  noiseCanvas = canvas;
  return canvas;
}

function drawGrain(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
): void {
  const grain = clamp(scene.grain, 0, 0.3);
  if (grain <= 0.002) return;
  const noise = getNoiseCanvas();
  if (!noise) return;
  const pattern = ctx.createPattern(noise, 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = clamp(grain * 2.4, 0, 0.85);
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/**
 * Draw one frame of a scene. The function is pure with respect to inputs:
 * the same scene, size, time and images produce the same frame every time.
 */
export function renderScene(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  width: number,
  height: number,
  timeSeconds: number,
  images: SceneImageMap = {},
): void {
  const w = Math.max(2, Math.floor(width));
  const h = Math.max(2, Math.floor(height));
  const speed = Number.isFinite(scene.speed) ? clamp(scene.speed, 0.1, 3) : 1;
  const t = (Number.isFinite(timeSeconds) ? timeSeconds : 0) * speed;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const hasImage = drawBackdrop(ctx, scene, w, h, images);
  if (!hasImage) drawStyleScene(ctx, scene, w, h, t);
  drawAmbient(ctx, scene, w, h, t, hasImage);
  drawOrbs(ctx, scene, w, h, t);
  drawWaves(ctx, scene, w, h, t);
  drawGrid(ctx, scene, w, h, t);
  drawParticles(ctx, scene, w, h, t);
  drawPaper(ctx, w, h);
  drawVignette(ctx, scene, w, h);
  drawGrain(ctx, scene, w, h);

  ctx.restore();
}

export function clampBackingSize(width: number, height: number): [number, number] {
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(height));
  const pixels = w * h;
  if (pixels <= MAX_DEVICE_PIXELS) return [w, h];
  const scale = Math.sqrt(MAX_DEVICE_PIXELS / pixels);
  return [Math.max(2, Math.round(w * scale)), Math.max(2, Math.round(h * scale))];
}
