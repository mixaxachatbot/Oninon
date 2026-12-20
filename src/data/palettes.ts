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
  { id: 'dunes', name: 'Dunes', colors: ['#2a1435', '#c2553f', '#ffc46b'] },
  { id: 'big-sur', name: 'Big Sur', colors: ['#1a1030', '#e0627a', '#ffd0a8'] },
  { id: 'monterey', name: 'Monterey', colors: ['#140d33', '#5a46d6', '#ffb38f'] },
  { id: 'ventura', name: 'Ventura', colors: ['#101235', '#4a63e8', '#ff9a6a'] },
  { id: 'sonoma', name: 'Sonoma', colors: ['#2b0f2c', '#e0526b', '#ffd27a'] },
  { id: 'lagoon', name: 'Lagoon', colors: ['#051e26', '#1aa6a0', '#c1ffcf'] },
  { id: 'pacific', name: 'Pacific', colors: ['#1b1440', '#e8744a', '#ffd98a'] },
  { id: 'arctic', name: 'Arctic', colors: ['#051520', '#2a6a8a', '#d8f4ff'] },
  { id: 'eclipse', name: 'Eclipse', colors: ['#0b0714', '#4b2a5e', '#ffd27a'] },
  { id: 'gold', name: 'Gold', colors: ['#241405', '#d2842a', '#ffe5a3'] },
  { id: 'rose', name: 'Rose', colors: ['#260f22', '#b04c7e', '#ffd6c2'] },
  { id: 'glass', name: 'Glass', colors: ['#0e1030', '#4b5bd6', '#ffbe8f'] },
];

export function paletteById(id: string): Palette | undefined {
  return PALETTES.find((palette) => palette.id === id);
}
