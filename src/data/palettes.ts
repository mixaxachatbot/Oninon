export interface Palette {
  id: string;
  name: string;
  colors: readonly [string, string, string];
}

export const PALETTES: readonly Palette[] = [
  { id: 'aurora', name: 'Aurora', colors: ['#061525', '#0b5c63', '#46f0b0'] },
  { id: 'sunset', name: 'Sunset', colors: ['#180a2e', '#9b2c74', '#ffb45c'] },
  { id: 'neon', name: 'Neon', colors: ['#10072e', '#8a1f8f', '#ff8a4c'] },
  { id: 'forest', name: 'Forest', colors: ['#03140f', '#0a4633', '#86dd68'] },
  { id: 'rosewater', name: 'Rosewater', colors: ['#23133e', '#a455c9', '#ffc4d6'] },
  { id: 'ember', name: 'Ember', colors: ['#190710', '#b3233d', '#ffb347'] },
  { id: 'deep-sea', name: 'Deep Sea', colors: ['#040b18', '#123b66', '#5ac8fa'] },
  { id: 'mono', name: 'Monochrome', colors: ['#08080a', '#34343d', '#d8c5a3'] },
];

export function paletteById(id: string): Palette | undefined {
  return PALETTES.find((palette) => palette.id === id);
}
