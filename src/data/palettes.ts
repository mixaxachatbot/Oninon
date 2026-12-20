export interface Palette {
  id: string;
  name: string;
  colors: readonly [string, string, string];
}

export const PALETTES: readonly Palette[] = [
  { id: 'aurora', name: 'Aurora', colors: ['#151a29', '#254649', '#72b79d'] },
  { id: 'sunset', name: 'Sunset', colors: ['#17182e', '#434384', '#bea17f'] },
  { id: 'neon', name: 'Neon', colors: ['#1e172d', '#3a3a74', '#bb9079'] },
  { id: 'forest', name: 'Forest', colors: ['#11231e', '#1b352d', '#89ba77'] },
  { id: 'rosewater', name: 'Rosewater', colors: ['#1b1d36', '#686cb3', '#d2a5b3'] },
  { id: 'ember', name: 'Ember', colors: ['#131324', '#8e4854', '#bb9e77'] },
  { id: 'deep-sea', name: 'Deep Sea', colors: ['#131524', '#293350', '#7ca9bd'] },
  { id: 'mono', name: 'Monochrome', colors: ['#08080a', '#34343d', '#c3af8c'] },
  { id: 'dunes', name: 'Dunes', colors: ['#181a31', '#aa6557', '#c1a984'] },
  { id: 'big-sur', name: 'Big Sur', colors: ['#181b31', '#b97683', '#ccb29b'] },
  { id: 'monterey', name: 'Monterey', colors: ['#201831', '#6874b2', '#c7a392'] },
  { id: 'ventura', name: 'Ventura', colors: ['#1d1932', '#7670b7', '#c09884'] },
  { id: 'sonoma', name: 'Sonoma', colors: ['#17172f', '#b7707c', '#c4b08a'] },
  { id: 'lagoon', name: 'Lagoon', colors: ['#152429', '#417f7d', '#a3d1ae'] },
  { id: 'pacific', name: 'Pacific', colors: ['#1c2038', '#b78370', '#c6b590'] },
  { id: 'arctic', name: 'Arctic', colors: ['#141b27', '#3c5678', '#acc9d5'] },
  { id: 'eclipse', name: 'Eclipse', colors: ['#0b0714', '#303458', '#c4b08a'] },
  { id: 'gold', name: 'Gold', colors: ['#291e15', '#a78155', '#cbbd99'] },
  { id: 'rose', name: 'Rose', colors: ['#17172d', '#5757a0', '#d1b3a4'] },
  { id: 'glass', name: 'Glass', colors: ['#1c1830', '#7269b4', '#c7a892'] },
];

export function paletteById(id: string): Palette | undefined {
  return PALETTES.find((palette) => palette.id === id);
}
