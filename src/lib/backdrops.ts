import type { Scene } from '../types';
import { clamp01, lighten, mix, rgba } from './color';
import { mulberry32, toSeed } from './random';

const TAU = Math.PI * 2;
type Ctx = CanvasRenderingContext2D;
type Ridge = (u: number) => number;

function randomPhase(seed: number, salt: number): () => number {
  return mulberry32((toSeed(seed, 1) ^ Math.imul(salt, 2654435761)) >>> 0);
}

function phases(seed: number, salt: number, count: number): number[] {
  const random = randomPhase(seed, salt);
  const values: number[] = [];
  for (let index = 0; index < count; index += 1) values.push(random());
  return values;
}

function fillRidge(
  ctx: Ctx,
  w: number,
  h: number,
  ridge: Ridge,
  segments: number,
  fill: string | CanvasGradient,
  bottomY = h + 2,
): void {
  ctx.beginPath();
  ctx.moveTo(-2, bottomY);
  for (let index = 0; index <= segments; index += 1) {
    const u = index / segments;
    ctx.lineTo(u * w, ridge(u));
  }
  ctx.lineTo(w + 2, bottomY);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRidge(
  ctx: Ctx,
  w: number,
  ridge: Ridge,
  segments: number,
  stroke: string | CanvasGradient,
  lineWidth: number,
): void {
  ctx.beginPath();
  for (let index = 0; index <= segments; index += 1) {
    const u = index / segments;
    const x = u * w;
    const y = ridge(u);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(1, lineWidth);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawStars(
  ctx: Ctx,
  w: number,
  h: number,
  maxY: number,
  count: number,
  seed: number,
  salt: number,
  t: number,
  opacity: number,
): void {
  const random = mulberry32((toSeed(seed, 1) + salt * 7919) >>> 0);
  for (let index = 0; index < count; index += 1) {
    const x = random() * w;
    const y = random() * h * maxY;
    const sizeRoll = random();
    const brightRoll = random();
    const phase = random() * TAU;
    const speed = 0.5 + random() * 1.4;
    const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * speed + phase));
    const radius = Math.max(0.5, h * (0.0006 + 0.0019 * sizeRoll));
    const alpha = clamp01(opacity * twinkle * (0.35 + 0.65 * brightRoll));
    ctx.fillStyle = rgba(lighten('#cfe0ff', brightRoll * 0.3), alpha);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
    if (sizeRoll > 0.82) {
      const halo = ctx.createRadialGradient(x, y, 0, x, y, radius * 7);
      halo.addColorStop(0, rgba('#ffffff', alpha * 0.3));
      halo.addColorStop(1, rgba('#ffffff', 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, radius * 7, 0, TAU);
      ctx.fill();
    }
  }
}

function drawDunes(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 223, 26);

  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
  sky.addColorStop(0, mix(base, '#000000', 0.24));
  sky.addColorStop(0.4, base);
  sky.addColorStop(0.74, mid);
  sky.addColorStop(1, accent);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const sunX = w * (0.6 + p[0] * 0.2);
  const sunY = h * (0.26 + p[1] * 0.1);
  const sunR = Math.max(1, h * (0.13 + p[2] * 0.05));

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.3, sunX, sunY, sunR * 4.6);
  halo.addColorStop(0, rgba(lighten(accent, 0.4), 0.9));
  halo.addColorStop(0.2, rgba(accent, 0.55));
  halo.addColorStop(0.5, rgba(mid, 0.22));
  halo.addColorStop(1, rgba(mid, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const disc = ctx.createRadialGradient(sunX - sunR * 0.25, sunY - sunR * 0.25, 0, sunX, sunY, sunR);
  disc.addColorStop(0, 'rgba(255,255,255,0.96)');
  disc.addColorStop(0.55, rgba(lighten(accent, 0.45), 0.92));
  disc.addColorStop(1, rgba(accent, 0.72));
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, TAU);
  ctx.fill();

  const layers = 6;
  const segments = 72;
  for (let layer = 0; layer < layers; layer += 1) {
    const k = layer / (layers - 1);
    const baseY = h * (0.46 + k * 0.38);
    const amp = h * (0.045 + k * 0.062);
    const freq = 0.65 + p[3 + layer] * 0.85;
    const phase = p[9 + layer] * TAU;
    const drift = t * (0.06 - k * 0.04) * (layer % 2 === 0 ? 1 : -1);
    const ridge: Ridge = (u) => {
      const a = Math.sin(u * TAU * freq + phase + drift);
      const b = Math.sin(u * TAU * freq * 2.07 - phase * 1.6 - drift * 0.7);
      const c = Math.sin(u * TAU * freq * 0.5 + phase * 0.6 + drift * 0.35);
      return baseY - amp * (a * 0.5 + b * 0.2 + c * 0.5);
    };
    const lit =
      layer < layers - 2
        ? lighten(mix(accent, mid, 0.3 + k * 0.45), 0.24 - k * 0.08)
        : lighten(mix(mid, accent, 0.5), 0.06);
    const body = mix(mix(mid, accent, 0.35 - k * 0.25), base, 0.15 + k * 0.25);
    const shade = mix(mix(base, '#000000', 0.45), mid, 0.32 - k * 0.22);
    const fill = ctx.createLinearGradient(0, baseY - amp * 1.5, 0, h);
    fill.addColorStop(0, lit);
    fill.addColorStop(0.22, body);
    fill.addColorStop(1, shade);
    fillRidge(ctx, w, h, ridge, segments, fill);

    const rim = ctx.createLinearGradient(0, 0, w, 0);
    rim.addColorStop(0, rgba(lighten(accent, 0.5), 0));
    rim.addColorStop(0.5, rgba(lighten(accent, 0.55), 0.45 - k * 0.25));
    rim.addColorStop(1, rgba(lighten(accent, 0.5), 0));
    strokeRidge(ctx, w, ridge, segments, rim, h * 0.0022);
  }

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const haze = ctx.createLinearGradient(0, h * 0.34, 0, h * 0.72);
  haze.addColorStop(0, rgba(accent, 0));
  haze.addColorStop(0.55, rgba(accent, 0.14));
  haze.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = haze;
  ctx.fillRect(0, h * 0.34, w, h * 0.4);
  ctx.restore();
}

function drawPeaks(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 251, 22);
  const horizon = h * (0.63 + p[0] * 0.05);
  const lakeY = horizon + h * 0.035;

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, mix(base, '#000000', 0.3));
  sky.addColorStop(0.42, base);
  sky.addColorStop(0.76, mid);
  sky.addColorStop(1, accent);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const sunX = w * (0.28 + p[1] * 0.44);
  const sunY = h * (0.24 + p[2] * 0.12);
  const sunR = Math.max(1, h * (0.075 + p[3] * 0.035));

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 7);
  halo.addColorStop(0, rgba(lighten(accent, 0.4), 0.85));
  halo.addColorStop(0.22, rgba(accent, 0.42));
  halo.addColorStop(0.55, rgba(mid, 0.16));
  halo.addColorStop(1, rgba(mid, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const disc = ctx.createRadialGradient(sunX - sunR * 0.2, sunY - sunR * 0.2, 0, sunX, sunY, sunR);
  disc.addColorStop(0, 'rgba(255,255,255,0.97)');
  disc.addColorStop(0.6, rgba(lighten(accent, 0.5), 0.94));
  disc.addColorStop(1, rgba(accent, 0.82));
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, TAU);
  ctx.fill();

  const makeRidge = (
    baseY: number,
    amp: number,
    freq: number,
    phase: number,
    sharp: number,
  ): Ridge => {
    return (u) => {
      const a = Math.pow(Math.abs(Math.sin(u * TAU * freq + phase)), sharp);
      const b = Math.pow(Math.abs(Math.sin(u * TAU * freq * 2.13 + phase * 1.7)), sharp + 0.4);
      const c = Math.sin(u * TAU * freq * 0.47 + phase * 0.5) * 0.18;
      return baseY - amp * (a * 0.72 + b * 0.34 + c + 0.12);
    };
  };

  const far = makeRidge(horizon - h * 0.1, h * 0.17, 1.1 + p[4] * 0.5, p[5] * TAU, 1.45);
  const farFill = ctx.createLinearGradient(0, horizon - h * 0.3, 0, horizon + h * 0.06);
  farFill.addColorStop(0, lighten(mix(accent, mid, 0.5), 0.16));
  farFill.addColorStop(0.5, mix(mid, accent, 0.28));
  farFill.addColorStop(1, mix(mid, base, 0.3));
  fillRidge(ctx, w, h, far, 64, farFill);
  strokeRidge(ctx, w, far, 64, rgba(lighten(accent, 0.5), 0.42), h * 0.002);

  const near = makeRidge(horizon + h * 0.01, h * 0.17, 0.85 + p[6] * 0.4, p[7] * TAU, 1.7);
  const nearFill = ctx.createLinearGradient(0, horizon - h * 0.25, 0, lakeY + h * 0.05);
  nearFill.addColorStop(0, mix(mid, base, 0.22));
  nearFill.addColorStop(0.55, mix(mid, base, 0.52));
  nearFill.addColorStop(1, mix(base, '#000000', 0.35));
  fillRidge(ctx, w, h, near, 64, nearFill);
  strokeRidge(ctx, w, near, 64, rgba(lighten(accent, 0.35), 0.28), h * 0.0018);

  const water = ctx.createLinearGradient(0, lakeY, 0, h);
  water.addColorStop(0, mix(mid, accent, 0.5));
  water.addColorStop(0.3, mix(mid, base, 0.3));
  water.addColorStop(1, mix(base, '#000000', 0.42));
  ctx.fillStyle = water;
  ctx.fillRect(0, lakeY, w, h - lakeY);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const reflect = ctx.createLinearGradient(sunX - w * 0.14, 0, sunX + w * 0.14, 0);
  reflect.addColorStop(0, rgba(lighten(accent, 0.45), 0));
  reflect.addColorStop(0.5, rgba(lighten(accent, 0.5), 0.4));
  reflect.addColorStop(1, rgba(lighten(accent, 0.45), 0));
  ctx.fillStyle = reflect;
  ctx.fillRect(sunX - w * 0.14, lakeY, w * 0.28, h - lakeY);

  for (let index = 0; index < 13; index += 1) {
    const k = index / 12;
    const y = lakeY + Math.pow(k, 1.5) * (h - lakeY - h * 0.02) + h * 0.01;
    const halfW = w * (0.02 + k * 0.11) * (0.7 + 0.3 * Math.sin(t * 0.9 + index * 1.6));
    const shift = Math.sin(t * 0.6 + index * 1.9) * w * 0.015;
    const alpha = (0.5 - k * 0.25) * (0.5 + 0.5 * Math.sin(t * 1.1 + index * 0.9));
    if (alpha <= 0.008 || halfW <= 0.5) continue;
    const streak = ctx.createLinearGradient(sunX + shift - halfW, 0, sunX + shift + halfW, 0);
    streak.addColorStop(0, rgba(lighten(accent, 0.55), 0));
    streak.addColorStop(0.5, rgba(lighten(accent, 0.6), alpha));
    streak.addColorStop(1, rgba(lighten(accent, 0.55), 0));
    ctx.fillStyle = streak;
    ctx.fillRect(sunX + shift - halfW, y, halfW * 2, Math.max(1, h * 0.0028));
  }

  for (let row = 0; row < 6; row += 1) {
    const k = (row + 1) / 6;
    const yBase = lakeY + Math.pow(k, 1.5) * (h - lakeY);
    const amp = h * (0.002 + 0.006 * k);
    const phase = p[10 + row] * TAU + t * 0.5 * (row % 2 === 0 ? 1 : -1);
    const ripple: Ridge = (u) =>
      yBase +
      Math.sin(u * TAU * (1.8 + k) + phase) * amp +
      Math.sin(u * TAU * 3.7 - phase) * amp * 0.4;
    strokeRidge(ctx, w, ripple, 36, rgba(lighten(accent, 0.35), 0.08 + k * 0.12), h * 0.0016);
  }
  ctx.restore();

  const headland: Ridge = (u) => {
    const side = Math.min(u, 1 - u);
    const edge = Math.pow(1 - clamp01(side / 0.32), 1.8);
    const wobble =
      Math.sin(u * TAU * 3.1 + p[16] * TAU) * h * 0.022 +
      Math.sin(u * TAU * 7.3 + p[17] * TAU) * h * 0.01;
    return h * 0.92 - edge * h * 0.21 + wobble;
  };
  const headFill = ctx.createLinearGradient(0, h * 0.68, 0, h);
  headFill.addColorStop(0, mix(base, '#000000', 0.42));
  headFill.addColorStop(1, mix(base, '#000000', 0.82));
  fillRidge(ctx, w, h, headland, 64, headFill);
  strokeRidge(ctx, w, headland, 64, rgba(lighten(accent, 0.3), 0.16), h * 0.0016);
}

function drawRibbons(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 173, 30);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, mix(base, '#000000', 0.32));
  bg.addColorStop(0.55, base);
  bg.addColorStop(1, mix(mix(mid, base, 0.35), '#000000', 0.12));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const bedX = w * (0.3 + p[0] * 0.4);
  const bedY = h * (0.4 + p[1] * 0.25);
  const bed = ctx.createRadialGradient(bedX, bedY, 0, bedX, bedY, Math.max(w, h) * 0.62);
  bed.addColorStop(0, rgba(mid, 0.42));
  bed.addColorStop(0.55, rgba(accent, 0.14));
  bed.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = bed;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const ribbons = 5;
  const segments = 56;
  for (let index = 0; index < ribbons; index += 1) {
    const color =
      index === ribbons - 1
        ? lighten(accent, 0.22)
        : index % 2 === 0
          ? mix(accent, mid, 0.35)
          : mix(accent, mid, 0.75);
    const yBase = h * (0.14 + index * 0.185 + (p[index] - 0.5) * 0.06);
    const thick = h * (0.075 + p[index + 6] * 0.085);
    const phase = p[index + 11] * TAU;
    const freq = 0.75 + p[index + 16] * 0.7;
    const swing = h * (0.08 + p[index + 21] * 0.1);
    const dir = index % 2 === 0 ? 1 : -1;
    const drift = t * (0.1 + p[index + 2] * 0.06) * dir;
    const tilt = h * (p[index + 24] - 0.5) * 0.32;
    const center: Ridge = (u) =>
      yBase +
      Math.sin(u * TAU * freq + phase + drift) * swing * 0.62 +
      Math.sin(u * TAU * freq * 2.2 - phase * 1.6 - drift * 0.7) * swing * 0.24 +
      (u - 0.5) * tilt;
    const width = (u: number): number => {
      const env = Math.pow(Math.sin(Math.PI * clamp01(u)), 0.72);
      const fold = 0.55 + 0.45 * Math.sin(u * TAU * 1.7 + phase + t * 0.14 * dir + index);
      return thick * env * (0.35 + 0.65 * Math.abs(fold)) + h * 0.004;
    };
    const top: Ridge = (u) => center(u) - width(u) * 0.5;
    const bottom: Ridge = (u) => center(u) + width(u) * 0.5;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.beginPath();
    ctx.moveTo(0, top(0));
    for (let step = 1; step <= segments; step += 1) {
      const u = step / segments;
      ctx.lineTo(u * w, top(u));
    }
    for (let step = segments; step >= 0; step -= 1) {
      const u = step / segments;
      ctx.lineTo(u * w, bottom(u));
    }
    ctx.closePath();
    const alpha = Math.min(0.92, 0.42 + index * 0.055);
    const fill = ctx.createLinearGradient(0, 0, w, 0);
    fill.addColorStop(0, rgba(color, 0));
    fill.addColorStop(0.12, rgba(color, alpha * 0.5));
    fill.addColorStop(0.42, rgba(color, alpha));
    fill.addColorStop(0.58, rgba(lighten(color, 0.25), Math.min(1, alpha * 1.1)));
    fill.addColorStop(0.86, rgba(color, alpha * 0.5));
    fill.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.beginPath();
    for (let step = 0; step <= segments; step += 1) {
      const u = step / segments;
      const x = u * w;
      const y = top(u) + width(u) * 0.16;
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const edge = ctx.createLinearGradient(0, 0, w, 0);
    edge.addColorStop(0, rgba(lighten(color, 0.55), 0));
    edge.addColorStop(0.5, rgba(lighten(color, 0.55), 0.45));
    edge.addColorStop(1, rgba(lighten(color, 0.55), 0));
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(1, h * 0.0018);
    ctx.stroke();
    ctx.restore();
  }
}

function drawBloom(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 197, 34);

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, mix(base, '#000000', 0.28));
  bg.addColorStop(0.5, base);
  bg.addColorStop(1, mix(mid, base, 0.45));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let index = 0; index < 8; index += 1) {
    const roll = index % 3;
    const color = roll === 0 ? accent : roll === 1 ? mix(accent, mid, 0.55) : lighten(mid, 0.2);
    const cx = w * (0.05 + p[index] * 0.9 + Math.sin(t * 0.07 + index * 1.9) * 0.035);
    const cy = h * (0.08 + p[index + 8] * 0.84 + Math.cos(t * 0.06 + index * 1.3) * 0.03);
    const rx = Math.max(2, w * (0.26 + p[index + 16] * 0.26) * (0.92 + 0.08 * Math.sin(t * 0.22 + index)));
    const ratio = 0.5 + p[index + 24] * 0.35;
    const alpha = 0.62 + 0.1 * Math.sin(t * 0.18 + index * 2.1);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ratio);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    glow.addColorStop(0, rgba(lighten(color, 0.18), alpha));
    glow.addColorStop(0.42, rgba(color, alpha * 0.55));
    glow.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.46, 'rgba(255,255,255,0.07)');
  sheen.addColorStop(0.54, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawOcean(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 127, 14);
  const horizon = h * (0.56 + p[0] * 0.06);

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, mix(base, '#000000', 0.22));
  sky.addColorStop(0.42, base);
  sky.addColorStop(0.78, mid);
  sky.addColorStop(1, accent);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const sunX = w * (0.28 + p[1] * 0.44);
  const sunR = Math.max(1, h * (0.07 + p[2] * 0.035));
  const sunY = horizon - h * (0.035 + p[3] * 0.07);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const halo = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 7);
  halo.addColorStop(0, rgba(lighten(accent, 0.4), 0.85));
  halo.addColorStop(0.2, rgba(accent, 0.5));
  halo.addColorStop(0.5, rgba(mid, 0.2));
  halo.addColorStop(1, rgba(mid, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  for (let index = 0; index < 4; index += 1) {
    const cloudX = w * (0.12 + p[4 + index] * 0.76) + Math.sin(t * 0.06 + index) * w * 0.02;
    const cloudY = horizon * (0.2 + p[8 + index] * 0.5);
    const cloudW = Math.max(2, w * (0.16 + p[index] * 0.12));
    const cloudH = h * (0.012 + p[index + 2] * 0.012);
    ctx.save();
    ctx.translate(cloudX, cloudY);
    ctx.scale(1, cloudH / cloudW);
    const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, cloudW);
    cloud.addColorStop(0, rgba(lighten(accent, 0.25), 0.34));
    cloud.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = cloud;
    ctx.beginPath();
    ctx.arc(0, 0, cloudW, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const disc = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR);
  disc.addColorStop(0, 'rgba(255,255,255,0.98)');
  disc.addColorStop(0.6, rgba(lighten(accent, 0.45), 0.95));
  disc.addColorStop(1, rgba(accent, 0.85));
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, TAU);
  ctx.fill();

  const water = ctx.createLinearGradient(0, horizon, 0, h);
  water.addColorStop(0, mix(accent, mid, 0.25));
  water.addColorStop(0.22, mix(mid, accent, 0.18));
  water.addColorStop(0.6, mix(mid, base, 0.45));
  water.addColorStop(1, mix(base, '#000000', 0.3));
  ctx.fillStyle = water;
  ctx.fillRect(0, horizon, w, h - horizon);

  const hline = ctx.createLinearGradient(0, horizon - h * 0.012, 0, horizon + h * 0.02);
  hline.addColorStop(0, rgba(lighten(accent, 0.5), 0));
  hline.addColorStop(0.55, rgba(lighten(accent, 0.5), 0.55));
  hline.addColorStop(1, rgba(lighten(accent, 0.5), 0));
  ctx.fillStyle = hline;
  ctx.fillRect(0, horizon - h * 0.012, w, h * 0.032);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const rows = 9;
  for (let row = 0; row < rows; row += 1) {
    const k = (row + 1) / rows;
    const yBase = horizon + Math.pow(k, 1.75) * (h - horizon);
    const amp = h * (0.003 + 0.012 * k);
    const phase = p[row % p.length] * TAU + t * (0.45 - k * 0.2) * (row % 2 === 0 ? 1 : -1);
    const wave: Ridge = (u) =>
      yBase +
      Math.sin(u * TAU * (1.6 + k * 1.4) + phase) * amp +
      Math.sin(u * TAU * 3.3 - phase * 1.3) * amp * 0.45;
    strokeRidge(
      ctx,
      w,
      wave,
      40,
      rgba(lighten(accent, 0.35), 0.1 + k * 0.2),
      h * (0.0014 + k * 0.0022),
    );
  }

  ctx.save();
  ctx.translate(sunX, 0);
  const glints = 16;
  for (let index = 0; index < glints; index += 1) {
    const k = index / (glints - 1);
    const y = horizon + h * 0.015 + Math.pow(k, 1.5) * (h - horizon - h * 0.05);
    const halfW = w * (0.02 + k * 0.085) * (0.75 + 0.25 * Math.sin(t * 1.1 + index * 1.37));
    const wobble = Math.sin(t * 0.8 + index * 1.9) * w * 0.012;
    const alpha = (0.62 - k * 0.36) * (0.55 + 0.45 * Math.sin(t * 1.4 + index * 0.8));
    if (alpha <= 0.01 || halfW <= 0.5) continue;
    const streak = ctx.createLinearGradient(wobble - halfW, 0, wobble + halfW, 0);
    streak.addColorStop(0, rgba(lighten(accent, 0.5), 0));
    streak.addColorStop(0.5, rgba(lighten(accent, 0.55), alpha));
    streak.addColorStop(1, rgba(lighten(accent, 0.5), 0));
    ctx.fillStyle = streak;
    ctx.fillRect(wobble - halfW, y, halfW * 2, Math.max(1, h * (0.003 + k * 0.006)));
  }
  ctx.restore();
  ctx.restore();

  const shore: Ridge = (u) =>
    h * (0.975 + 0.02 * Math.sin(u * TAU * 0.7 + p[0] * TAU + t * 0.15)) -
    h * 0.035 * Math.max(0, 1 - Math.abs(u - 0.84) * 4);
  fillRidge(ctx, w, h, shore, 44, mix(base, '#000000', 0.55));
}

function drawAurora(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 149, 26);
  const horizonY = h * (0.74 + p[0] * 0.06);

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, mix(base, '#000000', 0.32));
  sky.addColorStop(0.48, base);
  sky.addColorStop(0.82, mix(base, mid, 0.65));
  sky.addColorStop(1, mix(mid, base, 0.2));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  drawStars(ctx, w, h, horizonY / h, 130, scene.seed, 211, t, 0.9);

  const curtains = 7;
  const segments = 64;
  for (let c = curtains - 1; c >= 0; c -= 1) {
    const k = c / (curtains - 1);
    const roll = c % 3;
    const color = roll === 0 ? lighten(accent, 0.12) : roll === 1 ? mix(accent, mid, 0.45) : lighten(mid, 0.35);
    const phase = p[c + 1] * TAU;
    const hang = h * (0.3 + p[c + 8] * 0.14) * (0.7 + k * 0.45);
    const centerY = h * (0.36 + p[c + 3] * 0.2) - k * h * 0.03;
    const freq = 1 + p[c + 11] * 0.9;
    const drift = t * (0.07 + k * 0.035) * (c % 2 === 0 ? 1 : -1);
    const sway = (u: number): number =>
      Math.sin(u * TAU * freq + phase + drift) * h * 0.065 +
      Math.sin(u * TAU * freq * 2.1 - phase * 1.4 - drift * 0.8) * h * 0.028;
    const envelope = (u: number): number =>
      0.45 + 0.55 * Math.pow(Math.sin(Math.PI * clamp01(u)), 0.6);
    const top: Ridge = (u) =>
      centerY +
      sway(u) -
      hang *
        envelope(u) *
        (0.75 + 0.25 * Math.sin(u * TAU * 1.7 + phase + t * 0.11));
    const bottom: Ridge = (u) => centerY + sway(u) + hang * envelope(u);

    ctx.beginPath();
    ctx.moveTo(0, top(0));
    for (let step = 1; step <= segments; step += 1) {
      const u = step / segments;
      ctx.lineTo(u * w, top(u));
    }
    for (let step = segments; step >= 0; step -= 1) {
      const u = step / segments;
      ctx.lineTo(u * w, bottom(u));
    }
    ctx.closePath();
    const minY = Math.max(0, centerY - hang * 1.4);
    const maxY = centerY + hang * 1.15;
    const alpha = (0.34 + 0.26 * (1 - k)) * (0.82 + 0.18 * Math.sin(t * 0.5 + phase));
    const fill = ctx.createLinearGradient(0, minY, 0, Math.max(minY + 1, maxY));
    fill.addColorStop(0, rgba(color, 0));
    fill.addColorStop(0.48, rgba(color, alpha * 0.28));
    fill.addColorStop(0.8, rgba(color, alpha * 0.8));
    fill.addColorStop(1, rgba(lighten(color, 0.38), alpha));
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.beginPath();
    for (let step = 0; step <= segments; step += 1) {
      const u = step / segments;
      const x = u * w;
      const y = bottom(u);
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rgba(lighten(color, 0.45), 0.38 * (1 - k * 0.4));
    ctx.lineWidth = Math.max(1, h * 0.0022);
    ctx.stroke();
  }
  ctx.restore();

  const hillBack: Ridge = (u) =>
    h * 0.84 -
    h * 0.055 * Math.sin(u * TAU * 0.8 + p[18] * TAU) -
    h * 0.028 * Math.sin(u * TAU * 2.3 + p[19] * TAU) -
    (1 - Math.min(1, Math.abs(u - 0.3) * 1.6)) * h * 0.035;
  const backFill = ctx.createLinearGradient(0, horizonY - h * 0.14, 0, h);
  backFill.addColorStop(0, mix(base, mid, 0.32));
  backFill.addColorStop(1, mix(base, '#000000', 0.72));
  fillRidge(ctx, w, h, hillBack, 56, backFill);

  const hillFront: Ridge = (u) =>
    h * 0.91 -
    h * 0.05 * Math.sin(u * TAU * 1.1 + p[20] * TAU + 1.2) -
    h * 0.024 * Math.sin(u * TAU * 2.9 + p[21] * TAU) +
    (1 - Math.min(1, Math.abs(u - 0.75) * 1.6)) * h * 0.045;
  const frontFill = ctx.createLinearGradient(0, h * 0.8, 0, h);
  frontFill.addColorStop(0, mix(base, '#000000', 0.55));
  frontFill.addColorStop(1, mix(base, '#000000', 0.88));
  fillRidge(ctx, w, h, hillFront, 56, frontFill);
  strokeRidge(ctx, w, hillFront, 56, rgba(lighten(accent, 0.2), 0.16), h * 0.0016);
}

function drawEclipse(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 89, 12);
  const minSide = Math.min(w, h);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, mix(base, '#000000', 0.35));
  bg.addColorStop(0.55, base);
  bg.addColorStop(1, mix(mid, base, 0.25));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const cx = w * (0.5 + (p[0] - 0.5) * 0.14);
  const cy = h * (0.47 + (p[1] - 0.5) * 0.08);
  const R = Math.max(2, minSide * (0.26 + p[2] * 0.04));
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.55);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  drawStars(ctx, w, h, 0.72, 70, scene.seed, 113, t, 0.8);

  const haloRadius = R * (2.9 + pulse * 0.25);
  const halo = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, haloRadius);
  halo.addColorStop(0, rgba(accent, 0.5));
  halo.addColorStop(0.32, rgba(accent, 0.22));
  halo.addColorStop(0.62, rgba(mid, 0.12));
  halo.addColorStop(1, rgba(mid, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, haloRadius, 0, TAU);
  ctx.fill();

  for (let ring = 1; ring <= 3; ring += 1) {
    const rr = R + minSide * 0.022 * ring * (1 + pulse * 0.04);
    ctx.strokeStyle = rgba(lighten(accent, 0.3), 0.34 - ring * 0.09);
    ctx.lineWidth = Math.max(1, minSide * 0.0035);
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();

  const disc = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.34, R * 0.05, cx, cy, R * 1.05);
  disc.addColorStop(0, mix(base, '#05050a', 0.5));
  disc.addColorStop(0.72, mix(base, '#000000', 0.72));
  disc.addColorStop(1, mix(base, '#000000', 0.86));
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const rim = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  rim.addColorStop(0, rgba(lighten(accent, 0.55), 0.95 - pulse * 0.2));
  rim.addColorStop(0.45, rgba(accent, 0.75));
  rim.addColorStop(1, rgba(mid, 0.35));
  ctx.strokeStyle = rim;
  ctx.lineWidth = Math.max(1, minSide * 0.007);
  ctx.beginPath();
  ctx.arc(cx, cy, R + ctx.lineWidth * 0.3, 0, TAU);
  ctx.stroke();
  ctx.restore();

  const ridge: Ridge = (u) => {
    const a = Math.sin(u * TAU * 0.9 + p[3] * TAU + t * 0.02);
    const b = Math.sin(u * TAU * 2.1 + p[4] * TAU);
    return (
      h * (0.86 + 0.025 * a + 0.012 * b) - (1 - Math.min(1, Math.abs(u - 0.5) * 1.8)) * h * 0.045
    );
  };
  const hill = ctx.createLinearGradient(0, h * 0.8, 0, h);
  hill.addColorStop(0, mix(base, '#000000', 0.55));
  hill.addColorStop(1, mix(base, '#000000', 0.9));
  fillRidge(ctx, w, h, ridge, 56, hill);
  strokeRidge(ctx, w, ridge, 56, rgba(lighten(accent, 0.3), 0.22), h * 0.0018);
}

function drawTopography(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 53, 16);
  const minSide = Math.min(w, h);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, mix(base, '#000000', 0.28));
  bg.addColorStop(0.5, base);
  bg.addColorStop(1, mix(mid, base, 0.2));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const islands = [
    {
      cx: w * (0.44 + (p[0] - 0.5) * 0.16),
      cy: h * (0.52 + (p[1] - 0.5) * 0.16),
      maxR: minSide * 0.46,
      levels: 12,
      ph1: p[2] * TAU,
      ph2: p[3] * TAU,
      ph3: p[4] * TAU,
      dir: 1,
    },
    {
      cx: w * (0.83 + (p[5] - 0.5) * 0.1),
      cy: h * (0.2 + (p[6] - 0.5) * 0.1),
      maxR: minSide * 0.24,
      levels: 8,
      ph1: p[7] * TAU,
      ph2: p[8] * TAU,
      ph3: p[9] * TAU,
      dir: -1,
    },
  ];
  const segments = 48;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineJoin = 'round';
  for (const isle of islands) {
    for (let level = isle.levels; level >= 1; level -= 1) {
      const k = level / isle.levels;
      const radius = isle.maxR * k;
      const drift = t * 0.05 * isle.dir;
      ctx.beginPath();
      for (let step = 0; step <= segments; step += 1) {
        const theta = (step / segments) * TAU;
        const wobble =
          1 +
          0.17 * Math.sin(3 * theta + isle.ph1 + level * 0.09 + drift) +
          0.09 * Math.sin(5 * theta + isle.ph2 - level * 0.06 - drift * 0.7) +
          0.05 * Math.sin(2 * theta + isle.ph3 + t * 0.03);
        const r = radius * wobble;
        const x = isle.cx + Math.cos(theta) * r;
        const y = isle.cy + Math.sin(theta) * r * 0.82;
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      const heat = 1 - k;
      const lineColor = mix(lighten(mid, 0.2), lighten(accent, 0.25), heat);
      if (level <= 3) {
        ctx.fillStyle = rgba(accent, 0.05 + heat * 0.05);
        ctx.fill();
      }
      ctx.strokeStyle = rgba(lineColor, 0.16 + heat * 0.5);
      ctx.lineWidth = Math.max(1, h * (0.0016 + heat * 0.0014));
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSpheres(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 71, 20);
  const minSide = Math.min(w, h);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, mix(base, '#000000', 0.2));
  bg.addColorStop(0.55, base);
  bg.addColorStop(1, mix(mid, base, 0.45));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5, h * 1.02);
  ctx.scale(1, 0.32);
  const floor = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.7);
  floor.addColorStop(0, rgba(mid, 0.42));
  floor.addColorStop(0.6, rgba(mid, 0.12));
  floor.addColorStop(1, rgba(mid, 0));
  ctx.fillStyle = floor;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.7, 0, TAU);
  ctx.fill();
  ctx.restore();

  for (let index = 0; index < 4; index += 1) {
    const big = index === 0;
    const cx =
      w * (big ? 0.34 + (p[0] - 0.5) * 0.14 : 0.18 + p[index] * 0.68) +
      Math.sin(t * 0.13 + index * 1.7) * w * 0.012;
    const cy =
      h * (big ? 0.56 + (p[1] - 0.5) * 0.1 : 0.24 + p[index + 5] * 0.46) +
      Math.cos(t * 0.11 + index * 2.3) * h * 0.012;
    const R = Math.max(
      2,
      minSide * (big ? 0.33 + p[2] * 0.03 : 0.14 + p[index + 10] * 0.12),
    );
    const color =
      index === 0 ? accent : index % 3 === 1 ? lighten(mid, 0.22) : mix(accent, mid, 0.5);

    ctx.save();
    ctx.translate(cx, cy + R * 0.94);
    ctx.scale(1, 0.3);
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 1.25);
    shadow.addColorStop(0, 'rgba(0,0,0,0.5)');
    shadow.addColorStop(0.6, 'rgba(0,0,0,0.2)');
    shadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.25, 0, TAU);
    ctx.fill();
    ctx.restore();

    const body = ctx.createRadialGradient(cx - R * 0.38, cy - R * 0.42, R * 0.02, cx, cy, R * 1.25);
    body.addColorStop(0, lighten(color, 0.72));
    body.addColorStop(0.2, lighten(color, 0.32));
    body.addColorStop(0.58, color);
    body.addColorStop(0.86, mix(color, base, 0.6));
    body.addColorStop(1, mix(color, base, 0.88));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();

    const rimWidth = Math.max(1, R * 0.02);
    ctx.strokeStyle = rgba(lighten(color, 0.55), 0.35);
    ctx.lineWidth = rimWidth;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, R - rimWidth * 0.5), 0, TAU);
    ctx.stroke();

    const spec = ctx.createRadialGradient(
      cx - R * 0.36,
      cy - R * 0.4,
      0,
      cx - R * 0.36,
      cy - R * 0.4,
      R * 0.42,
    );
    spec.addColorStop(0, 'rgba(255,255,255,0.7)');
    spec.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    spec.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = spec;
    ctx.beginPath();
    ctx.arc(cx - R * 0.36, cy - R * 0.4, R * 0.42, 0, TAU);
    ctx.fill();
  }
}

function drawSwirl(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 31, 4);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, mix(base, '#000000', 0.3));
  bg.addColorStop(0.55, base);
  bg.addColorStop(1, mix(mid, base, 0.25));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const cx = w * (0.48 + (p[0] - 0.5) * 0.12);
  const cy = h * (0.5 + (p[1] - 0.5) * 0.12);
  const maxR = Math.hypot(w, h) * 0.62;
  const layers = 4;
  const blades = 11;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let layer = layers - 1; layer >= 0; layer -= 1) {
    const k = layer / (layers - 1);
    const outerR = maxR * (0.42 + 0.58 * ((layer + 1) / layers));
    const innerR = outerR * (0.06 + 0.08 * k);
    const halfWidth = 0.085 + 0.04 * k;
    const twist = (0.55 + 0.45 * p[layer % p.length]) * (layer % 2 === 0 ? 1 : -1);
    const spin = t * 0.045 * (layer % 2 === 0 ? 1 : -1.3) + layer * 0.42;
    const color =
      layer % 3 === 0
        ? lighten(accent, 0.12)
        : layer % 3 === 1
          ? mix(accent, mid, 0.45)
          : lighten(mid, 0.25);
    const alpha = 0.3 + 0.14 * k;
    for (let blade = 0; blade < blades; blade += 1) {
      const a = spin + (blade / blades) * TAU;
      const steps = 7;
      ctx.beginPath();
      for (let step = 0; step <= steps; step += 1) {
        const k2 = step / steps;
        const r = innerR + (outerR - innerR) * k2;
        const ang = a + twist * k2 - halfWidth * (0.35 + 0.65 * k2);
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r * 0.82;
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let step = steps; step >= 0; step -= 1) {
        const k2 = step / steps;
        const r = innerR + (outerR - innerR) * k2;
        const ang = a + twist * k2 + halfWidth * (0.35 + 0.65 * k2);
        ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r * 0.82);
      }
      ctx.closePath();
      const gx = cx + Math.cos(a + twist * 0.5) * outerR;
      const gy = cy + Math.sin(a + twist * 0.5) * outerR * 0.82;
      const fill = ctx.createLinearGradient(cx, cy, gx, gy);
      fill.addColorStop(0, rgba(color, alpha * 0.15));
      fill.addColorStop(0.45, rgba(color, alpha * 0.45));
      fill.addColorStop(1, rgba(lighten(color, 0.35), alpha));
      ctx.fillStyle = fill;
      ctx.fill();
    }
  }

  const coreRadius = Math.max(2, maxR * 0.28);
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreRadius);
  core.addColorStop(0, rgba(lighten(accent, 0.5), 0.55));
  core.addColorStop(0.4, rgba(accent, 0.2));
  core.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, coreRadius, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Rolling hills, soft light and calm water: a quiet landscape built for still wallpapers. */
function drawHills(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 311, 44);
  const waterY = h * 0.855;

  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.86);
  sky.addColorStop(0, mix(base, '#03040a', 0.42));
  sky.addColorStop(0.28, base);
  sky.addColorStop(0.58, mix(base, mid, 0.55));
  sky.addColorStop(0.82, mid);
  sky.addColorStop(1, mix(mid, accent, 0.62));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const sunX = w * (0.26 + p[0] * 0.48);
  const sunY = h * (0.2 + p[1] * 0.14);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const glowRadius = Math.max(w, h) * (0.42 + p[2] * 0.16);
  const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, glowRadius);
  glow.addColorStop(0, rgba(lighten(accent, 0.35), 0.5));
  glow.addColorStop(0.22, rgba(mix(accent, mid, 0.4), 0.3));
  glow.addColorStop(0.55, rgba(mid, 0.15));
  glow.addColorStop(1, rgba(mid, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const coreRadius = Math.max(1, h * (0.07 + p[3] * 0.04));
  const core = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, coreRadius);
  core.addColorStop(0, rgba(lighten(accent, 0.75), 0.85));
  core.addColorStop(0.45, rgba(lighten(accent, 0.35), 0.38));
  core.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(sunX, sunY, coreRadius, 0, TAU);
  ctx.fill();

  for (let index = 0; index < 3; index += 1) {
    const cx = w * (0.08 + p[4 + index] * 0.84);
    const cy = h * (0.12 + p[8 + index] * 0.32);
    const rx = Math.max(2, w * (0.2 + p[12 + index] * 0.2));
    const ry = rx * (0.1 + p[15 + index] * 0.07);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    cloud.addColorStop(0, rgba(lighten(accent, 0.2), 0.15));
    cloud.addColorStop(0.55, rgba(mix(accent, mid, 0.5), 0.08));
    cloud.addColorStop(1, rgba(mid, 0));
    ctx.fillStyle = cloud;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const layers = 6;
  const segments = 110;
  const sunK = clamp01(sunX / w);
  for (let layer = 0; layer < layers; layer += 1) {
    const k = layer / (layers - 1);
    const baseY = h * (0.42 + k * 0.34 + (p[20 + layer] - 0.5) * 0.05);
    const amp = h * (0.09 + p[26 + layer] * 0.06) * (0.55 + k * 0.55);
    const freq = 0.55 + p[30 + layer] * 0.55;
    const phase = p[6 + layer] * TAU;
    const phase2 = p[12 + layer] * TAU;
    const drift = t * 0.012 * (layer % 2 === 0 ? 1 : -1);
    const peaky = layer % 2 === 1;
    const ridge: Ridge = (u) => {
      const a = Math.sin(u * TAU * freq + phase + drift);
      const b = Math.sin(u * TAU * freq * 2.07 - phase2 - drift * 0.6);
      const c = Math.sin(u * TAU * freq * 0.48 + phase2 * 0.7);
      const shape = peaky
        ? 0.6 * (1 - 2 * Math.pow(Math.abs(a), 1.35)) + 0.22 * b + 0.35 * c
        : 0.62 * a + 0.24 * b + 0.42 * c;
      const valley = Math.sin(u * Math.PI);
      return baseY - amp * (shape * 0.72 + 0.18 * valley);
    };

    const lit = mix(mix(accent, mid, 0.25 + k * 0.35), base, 0.08 + k * 0.2);
    const body = mix(mix(mid, base, 0.35 + k * 0.35), base, k * 0.15);
    const shade = mix(base, '#04050a', 0.35 + k * 0.3);
    const fill = ctx.createLinearGradient(0, baseY - amp * 1.1, 0, waterY + h * 0.06);
    fill.addColorStop(0, lighten(lit, 0.16 - k * 0.1));
    fill.addColorStop(0.16, lit);
    fill.addColorStop(0.52, body);
    fill.addColorStop(1, shade);
    fillRidge(ctx, w, h, ridge, segments, fill, waterY + h * 0.06);

    const rim = ctx.createLinearGradient(0, 0, w, 0);
    rim.addColorStop(0, rgba(lighten(accent, 0.4), 0.05 + (1 - k) * 0.1));
    rim.addColorStop(Math.max(0.02, sunK - 0.22), rgba(lighten(accent, 0.45), 0.14 + (1 - k) * 0.12));
    rim.addColorStop(sunK, rgba(lighten(accent, 0.65), 0.62 - k * 0.32));
    rim.addColorStop(Math.min(0.98, sunK + 0.22), rgba(lighten(accent, 0.45), 0.12 + (1 - k) * 0.1));
    rim.addColorStop(1, rgba(lighten(accent, 0.4), 0.04));
    strokeRidge(ctx, w, ridge, segments, rim, h * (0.0034 - k * 0.0012));

    if (layer < layers - 1) {
      const mistTop = baseY - amp * 0.5;
      const mist = ctx.createLinearGradient(0, mistTop, 0, mistTop + amp * 2.1);
      mist.addColorStop(0, rgba(accent, 0));
      mist.addColorStop(0.5, rgba(accent, 0.09 + (1 - k) * 0.08));
      mist.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = mist;
      ctx.fillRect(0, mistTop, w, amp * 2.1);
    }
  }

  // Calm water with a soft path of light.
  const water = ctx.createLinearGradient(0, waterY, 0, h);
  water.addColorStop(0, mix(accent, mid, 0.45));
  water.addColorStop(0.12, mix(mid, accent, 0.2));
  water.addColorStop(0.48, mix(mid, base, 0.45));
  water.addColorStop(1, mix(base, '#03040a', 0.42));
  ctx.fillStyle = water;
  ctx.fillRect(0, waterY, w, h - waterY);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let row = 0; row < 18; row += 1) {
    const k = row / 17;
    const y = waterY + h * 0.008 + Math.pow(k, 1.45) * (h - waterY - h * 0.025);
    const halfW = w * (0.03 + k * 0.13) * (0.72 + 0.28 * Math.sin(k * 19 + p[36] * TAU + t * 0.25));
    const wobble = Math.sin(k * 13 + p[37] * TAU + t * 0.18) * w * 0.016;
    const alpha = (0.46 - k * 0.32) * (0.7 + 0.3 * Math.cos(k * 11 + t * 0.2));
    if (alpha <= 0.01 || halfW <= 0.5) continue;
    const streak = ctx.createLinearGradient(sunX + wobble - halfW, 0, sunX + wobble + halfW, 0);
    streak.addColorStop(0, rgba(lighten(accent, 0.5), 0));
    streak.addColorStop(0.5, rgba(lighten(accent, 0.62), alpha));
    streak.addColorStop(1, rgba(lighten(accent, 0.5), 0));
    ctx.fillStyle = streak;
    ctx.fillRect(sunX + wobble - halfW, y, halfW * 2, Math.max(1, h * (0.0022 + k * 0.004)));
  }

  for (let row = 0; row < 5; row += 1) {
    const k = (row + 1) / 5;
    const yBase = waterY + Math.pow(k, 1.5) * (h - waterY);
    const amp = h * (0.002 + 0.004 * k);
    const phase = p[38 - row] * TAU + t * 0.14 * (row % 2 === 0 ? 1 : -1);
    const ripple: Ridge = (u) =>
      yBase +
      Math.sin(u * TAU * (1.7 + k) + phase) * amp +
      Math.sin(u * TAU * 4.1 - phase) * amp * 0.35;
    strokeRidge(ctx, w, ripple, 80, rgba(lighten(accent, 0.35), 0.06 + k * 0.09), h * 0.0014);
  }
  ctx.restore();

  const shoreline = ctx.createLinearGradient(0, waterY - h * 0.008, 0, waterY + h * 0.014);
  shoreline.addColorStop(0, rgba(lighten(accent, 0.5), 0));
  shoreline.addColorStop(0.5, rgba(lighten(accent, 0.55), 0.42));
  shoreline.addColorStop(1, rgba(lighten(accent, 0.5), 0));
  ctx.fillStyle = shoreline;
  ctx.fillRect(0, waterY - h * 0.008, w, h * 0.022);

  // Dark foreground headlands frame the view.
  const headland = (side: 'left' | 'right', span: number, lift: number, wobbleSeed: number): void => {
    const land: Ridge = (u) => {
      const x = side === 'left' ? u : 1 - u;
      if (x >= span) return h + 4;
      const edge = Math.pow(1 - x / span, 1.55);
      const bump = 0.82 + 0.18 * Math.sin((x / span) * Math.PI * 2.2 + wobbleSeed);
      return h * 1.02 - h * lift * edge * bump;
    };
    const fill = ctx.createLinearGradient(0, h * (1.02 - lift), 0, h);
    fill.addColorStop(0, mix(base, '#03040a', 0.52));
    fill.addColorStop(1, mix(base, '#020308', 0.86));
    fillRidge(ctx, w, h, land, 70, fill);
    strokeRidge(ctx, w, land, 70, rgba(lighten(accent, 0.3), 0.2), h * 0.0018);
  };
  headland('left', 0.32, 0.16, p[31] * TAU);
  headland('right', 0.24, 0.1, p[32] * TAU);
}

/** Broad sculpted folds with satin highlights and soft cast shadows. */
function drawSilk(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 419, 44);
  const deepTone = mix(base, '#03030a', 0.45);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, mix(base, '#05050c', 0.35));
  bg.addColorStop(0.5, base);
  bg.addColorStop(1, mix(base, mid, 0.35));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const glowX = w * (0.24 + p[0] * 0.5);
  const glowY = h * (0.24 + p[1] * 0.3);
  const glowRadius = Math.max(w, h) * 0.62;
  const glow = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, glowRadius);
  glow.addColorStop(0, rgba(accent, 0.28));
  glow.addColorStop(0.5, rgba(mid, 0.14));
  glow.addColorStop(1, rgba(mid, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const folds = 6;
  const segments = 72;

  const bandPath = (top: Ridge, bottom: Ridge): void => {
    ctx.beginPath();
    ctx.moveTo(0, top(0));
    for (let step = 1; step <= segments; step += 1) {
      const u = step / segments;
      ctx.lineTo(u * w, top(u));
    }
    for (let step = segments; step >= 0; step -= 1) {
      const u = step / segments;
      ctx.lineTo(u * w, bottom(u));
    }
    ctx.closePath();
  };

  for (let layer = 0; layer < folds; layer += 1) {
    const k = layer / (folds - 1);
    const phase = p[2 + layer] * TAU;
    const freq = 0.5 + p[8 + layer] * 0.55;
    const swing = h * (0.11 + p[14 + layer] * 0.09);
    const yBase = h * (0.08 + k * 0.86 + (p[20 + layer] - 0.5) * 0.06);
    const tilt = (p[26 + layer] - 0.5) * h * 0.42;
    const drift = t * 0.02 * (layer % 2 === 0 ? 1 : -1);
    const center: Ridge = (u) =>
      yBase +
      Math.sin(u * TAU * freq + phase + drift) * swing +
      Math.sin(u * TAU * freq * 0.5 + phase * 1.6 - drift * 0.5) * swing * 0.55 +
      (u - 0.5) * tilt;
    const thickness = h * (0.3 + p[30 + layer] * 0.2);
    const top: Ridge = (u) =>
      center(u) - thickness * (0.5 + 0.16 * Math.sin(u * TAU * freq * 1.7 + phase * 0.9));
    const bottom: Ridge = (u) =>
      center(u) + thickness * (0.5 + 0.14 * Math.cos(u * TAU * freq * 1.3 - phase * 0.7));

    const toneRoll = p[36 + layer];
    const satin = toneRoll < 0.34 ? accent : toneRoll < 0.68 ? mix(accent, mid, 0.45) : mix(mid, accent, 0.2);
    const tone = mix(satin, base, 0.1 + (1 - k) * 0.3);
    const crest = lighten(tone, 0.42);

    bandPath(top, bottom);
    const topCenter = top(0.5);
    const bottomCenter = bottom(0.5);
    const fill = ctx.createLinearGradient(0, topCenter, 0, Math.max(topCenter + 1, bottomCenter));
    fill.addColorStop(0, mix(tone, deepTone, 0.55));
    fill.addColorStop(0.1, mix(tone, crest, 0.55));
    fill.addColorStop(0.24, crest);
    fill.addColorStop(0.46, tone);
    fill.addColorStop(0.74, mix(tone, base, 0.55));
    fill.addColorStop(0.92, mix(tone, deepTone, 0.72));
    fill.addColorStop(0.98, mix(tone, accent, 0.3));
    fill.addColorStop(1, deepTone);
    ctx.fillStyle = fill;
    ctx.fill();

    // A glossy sheen that follows the top of the fold.
    const sheenTop: Ridge = (u) => top(u) + thickness * 0.07;
    const sheenBottom: Ridge = (u) =>
      top(u) + thickness * (0.26 + 0.08 * Math.sin(u * TAU * freq + phase));
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    bandPath(sheenTop, sheenBottom);
    const sheen = ctx.createLinearGradient(0, 0, w, 0);
    sheen.addColorStop(0, rgba(lighten(tone, 0.65), 0));
    sheen.addColorStop(0.2, rgba(lighten(tone, 0.65), 0.22));
    sheen.addColorStop(0.5, rgba(lighten(tone, 0.78), 0.52 - k * 0.16));
    sheen.addColorStop(0.8, rgba(lighten(tone, 0.65), 0.2));
    sheen.addColorStop(1, rgba(lighten(tone, 0.65), 0));
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.restore();

    // A soft shadow falls below the fold onto the layers behind it.
    const shadowTop: Ridge = (u) => bottom(u) - h * 0.006;
    const shadowBottom: Ridge = (u) => bottom(u) + h * (0.07 + 0.04 * k);
    bandPath(shadowTop, shadowBottom);
    const shadowBase = shadowBottom(0.5);
    const shadow = ctx.createLinearGradient(0, shadowTop(0.5), 0, Math.max(shadowTop(0.5) + 1, shadowBase));
    shadow.addColorStop(0, rgba('#000000', 0.32));
    shadow.addColorStop(0.45, rgba('#000000', 0.12));
    shadow.addColorStop(1, rgba('#000000', 0));
    ctx.fillStyle = shadow;
    ctx.fill();

    const rim = ctx.createLinearGradient(0, 0, w, 0);
    rim.addColorStop(0, rgba(lighten(accent, 0.5), 0));
    rim.addColorStop(0.2, rgba(lighten(accent, 0.55), 0.28));
    rim.addColorStop(0.5, rgba(lighten(accent, 0.7), 0.7 - k * 0.26));
    rim.addColorStop(0.8, rgba(lighten(accent, 0.55), 0.24));
    rim.addColorStop(1, rgba(lighten(accent, 0.5), 0));
    strokeRidge(ctx, w, top, segments, rim, h * 0.0026);
  }

  // Two fine threads of light drift across the folds.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let index = 0; index < 2; index += 1) {
    const phase = p[40 + index] * TAU;
    const yBase = h * (0.34 + index * 0.28) + (p[42 + index] - 0.5) * h * 0.1;
    const amp = h * (0.1 + p[43 - index] * 0.06);
    const thread: Ridge = (u) =>
      yBase +
      Math.sin(u * TAU * (0.7 + index * 0.3) + phase + t * 0.03) * amp +
      (u - 0.5) * (index === 0 ? -h * 0.24 : h * 0.2);
    const line = ctx.createLinearGradient(0, 0, w, 0);
    line.addColorStop(0, rgba(lighten(accent, 0.6), 0));
    line.addColorStop(0.3, rgba(lighten(accent, 0.65), 0.28));
    line.addColorStop(0.62, rgba(lighten(accent, 0.8), 0.5));
    line.addColorStop(1, rgba(lighten(accent, 0.6), 0));
    strokeRidge(ctx, w, thread, 90, line, h * (0.0014 + index * 0.0006));
  }
  ctx.restore();
}

/** Large soft colour fields crossed by two arcs of light: a calm mesh-gradient look. */
function drawAura(ctx: Ctx, scene: Scene, w: number, h: number, t: number): void {
  const [base, mid, accent] = scene.colors;
  const p = phases(scene.seed, 587, 40);

  const bg = ctx.createLinearGradient(0, 0, w * 0.6, h);
  bg.addColorStop(0, mix(base, '#04040b', 0.32));
  bg.addColorStop(0.48, base);
  bg.addColorStop(1, mix(base, mid, 0.4));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const fields = 6;
  for (let index = 0; index < fields; index += 1) {
    const roll = index % 3;
    const color = roll === 0 ? accent : roll === 1 ? mix(accent, mid, 0.5) : lighten(mid, 0.18);
    const cx = w * (0.08 + p[index] * 0.84);
    const cy = h * (0.1 + p[index + 8] * 0.8);
    const rx = Math.max(2, w * (0.34 + p[index + 16] * 0.24) * (0.96 + 0.04 * Math.sin(t * 0.16 + index)));
    const ry = rx * (0.62 + p[index + 24] * 0.32);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    glow.addColorStop(0, rgba(lighten(color, 0.28), 0.68));
    glow.addColorStop(0.34, rgba(color, 0.44));
    glow.addColorStop(0.68, rgba(mix(color, base, 0.35), 0.18));
    glow.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  const arcs = 2;
  const segments = 80;
  for (let arcIndex = 0; arcIndex < arcs; arcIndex += 1) {
    const phase = p[31 + arcIndex] * TAU;
    const yBase = h * (0.38 + arcIndex * 0.2);
    const amp = h * (0.1 + p[33 + arcIndex] * 0.06);
    const thickness = h * (0.17 - arcIndex * 0.06);
    const tilt = (p[35 + arcIndex] - 0.5) * h * 0.3;
    const dir = arcIndex === 0 ? 1 : -1;
    const center: Ridge = (u) =>
      yBase +
      Math.sin(u * TAU * (0.62 + arcIndex * 0.2) + phase + t * 0.03 * dir) * amp +
      (u - 0.5) * tilt;
    const top: Ridge = (u) =>
      center(u) - thickness * (0.4 + 0.16 * Math.sin(u * TAU * 1.4 + phase * 0.7));
    const bottom: Ridge = (u) =>
      center(u) + thickness * (0.4 + 0.14 * Math.sin(u * TAU * 1.1 - phase));
    ctx.beginPath();
    ctx.moveTo(0, top(0));
    for (let step = 1; step <= segments; step += 1) {
      const u = step / segments;
      ctx.lineTo(u * w, top(u));
    }
    for (let step = segments; step >= 0; step -= 1) {
      const u = step / segments;
      ctx.lineTo(u * w, bottom(u));
    }
    ctx.closePath();
    const light = lighten(accent, arcIndex === 0 ? 0.55 : 0.72);
    const sheen = ctx.createLinearGradient(0, 0, w, 0);
    sheen.addColorStop(0, rgba(light, 0));
    sheen.addColorStop(0.22, rgba(light, 0.16));
    sheen.addColorStop(0.5, rgba(light, arcIndex === 0 ? 0.4 : 0.32));
    sheen.addColorStop(0.78, rgba(light, 0.16));
    sheen.addColorStop(1, rgba(light, 0));
    ctx.fillStyle = sheen;
    ctx.fill();
  }
  ctx.restore();

  const baseShade = ctx.createLinearGradient(0, h * 0.7, 0, h);
  baseShade.addColorStop(0, rgba(base, 0));
  baseShade.addColorStop(1, rgba(mix(base, '#020208', 0.5), 0.5));
  ctx.fillStyle = baseShade;
  ctx.fillRect(0, h * 0.7, w, h * 0.3);
}

/**
 * Paint the backdrop for the scene's style. The classic gradient needs no extra work,
 * so it is skipped here and left to the base gradient in the renderer.
 */
export function drawStyleScene(
  ctx: Ctx,
  scene: Scene,
  width: number,
  height: number,
  timeSeconds: number,
): void {
  const w = Math.max(2, Math.floor(width));
  const h = Math.max(2, Math.floor(height));
  const t = Number.isFinite(timeSeconds) ? timeSeconds : 0;
  switch (scene.style) {
    case 'dunes':
      drawDunes(ctx, scene, w, h, t);
      break;
    case 'peaks':
      drawPeaks(ctx, scene, w, h, t);
      break;
    case 'ribbons':
      drawRibbons(ctx, scene, w, h, t);
      break;
    case 'bloom':
      drawBloom(ctx, scene, w, h, t);
      break;
    case 'ocean':
      drawOcean(ctx, scene, w, h, t);
      break;
    case 'aurora':
      drawAurora(ctx, scene, w, h, t);
      break;
    case 'eclipse':
      drawEclipse(ctx, scene, w, h, t);
      break;
    case 'topography':
      drawTopography(ctx, scene, w, h, t);
      break;
    case 'spheres':
      drawSpheres(ctx, scene, w, h, t);
      break;
    case 'swirl':
      drawSwirl(ctx, scene, w, h, t);
      break;
    case 'hills':
      drawHills(ctx, scene, w, h, t);
      break;
    case 'silk':
      drawSilk(ctx, scene, w, h, t);
      break;
    case 'aura':
      drawAura(ctx, scene, w, h, t);
      break;
    default:
      break;
  }
}
