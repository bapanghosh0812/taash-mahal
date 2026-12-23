/**
 * Cosmetics catalog. Everything is drawn in code (SVG/CSS) from these parameters,
 * so adding an item is one line and the download stays tiny.
 */

export type Kind = 'back' | 'table' | 'face' | 'frame' | 'emote';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'exclusive';

export interface Item {
  id: string;
  kind: Kind;
  name: string;
  rarity: Rarity;
  /** coin price; 0 with `source` means it can only be won */
  price: number;
  source?: string;
  p: Record<string, string | number>;
}

export const RARITY_PRICE: Record<Rarity, number> = { common: 2_500, rare: 9_000, epic: 30_000, legendary: 120_000, exclusive: 0 };
export const RARITY_COLOR: Record<Rarity, string> = {
  common: '#a9b4c6', rare: '#4fb3ff', epic: '#c46bff', legendary: '#ffb020', exclusive: '#ff5d7a',
};

export interface Palette { id: string; name: string; a: string; b: string; c: string; ink: string }

export const PALETTES: Palette[] = [
  { id: 'royal', name: 'Neel', a: '#141d42', b: '#2b3f80', c: '#e8c06c', ink: '#f6e7c2' },
  { id: 'emerald', name: 'Tota', a: '#0c3527', b: '#1d6b4a', c: '#ecc66f', ink: '#e6f2d8' },
  { id: 'sapphire', name: 'Firozi', a: '#08414b', b: '#158892', c: '#f6e3b2', ink: '#eafaf4' },
  { id: 'ruby', name: 'Lakh', a: '#520d18', b: '#a02231', c: '#efc170', ink: '#fdebcb' },
  { id: 'onyx', name: 'Kajal', a: '#0f0d0c', b: '#2b2622', c: '#dcb465', ink: '#f2e6cf' },
  { id: 'saffron', name: 'Haldi', a: '#9a4f07', b: '#e59d1e', c: '#6a1a12', ink: '#fff3d3' },
  { id: 'peacock', name: 'Mor', a: '#06304c', b: '#0e7668', c: '#f2bb3c', ink: '#e2f7ec' },
  { id: 'rose', name: 'Gulabi', a: '#7f2444', b: '#d4657f', c: '#fdecd2', ink: '#fff2ec' },
];

export const PATTERNS = [
  { id: 'jali', name: 'Jali' },
  { id: 'mandala', name: 'Mandala' },
  { id: 'chevron', name: 'Chevron' },
  { id: 'lotus', name: 'Lotus' },
  { id: 'stars', name: 'Starfield' },
  { id: 'waves', name: 'Ganga Waves' },
  { id: 'mosaic', name: 'Mosaic' },
  { id: 'sunburst', name: 'Sunburst' },
] as const;

export const FELTS = [
  { id: 'green', name: 'Tota Green', a: '#1c6a48', b: '#0d3d2a' },
  { id: 'teal', name: 'Firozi', a: '#12707a', b: '#083f48' },
  { id: 'navy', name: 'Neel', a: '#2a3f7e', b: '#131d44' },
  { id: 'plum', name: 'Jamun', a: '#5b2650', b: '#2d1028' },
  { id: 'maroon', name: 'Lakh Red', a: '#8e1f2d', b: '#470c16' },
  { id: 'graphite', name: 'Kajal', a: '#37322e', b: '#171412' },
  { id: 'saffron', name: 'Kesar', a: '#b4560f', b: '#5a2606' },
  { id: 'jade', name: 'Dhani', a: '#5c7d36', b: '#2c4218' },
] as const;

export const RIMS = [
  { id: 'teak', name: 'Teak', a: '#7a4524', b: '#43230f', c: '#c78b4e' },
  { id: 'gold', name: 'Brass Inlay', a: '#4a2517', b: '#26110a', c: '#e6b658' },
  { id: 'marble', name: 'Marble', a: '#ece5d9', b: '#b8ad9d', c: '#d9a94f' },
] as const;

export const FACES = [
  { id: 'classic', name: 'Ivory Classic', rarity: 'common' as Rarity },
  { id: 'four', name: 'Four Colour', rarity: 'common' as Rarity },
  { id: 'minimal', name: 'Minimal', rarity: 'rare' as Rarity },
  { id: 'midnight', name: 'Midnight', rarity: 'epic' as Rarity },
  { id: 'royal', name: 'Royal Gold', rarity: 'epic' as Rarity },
  { id: 'neon', name: 'Neon Nights', rarity: 'legendary' as Rarity },
];

export const FRAMES = [
  { id: 'plain', name: 'Simple Ring', style: 'ring', c1: '#ffffff', c2: '#cfd6e2', rarity: 'common' as Rarity },
  { id: 'bronze', name: 'Bronze Ring', style: 'ring', c1: '#e0a070', c2: '#7a4a2a', rarity: 'common' as Rarity },
  { id: 'silver', name: 'Silver Ring', style: 'ring', c1: '#f2f5fa', c2: '#7d8aa0', rarity: 'common' as Rarity },
  { id: 'mint', name: 'Mint', style: 'ring', c1: '#a6ffe0', c2: '#19a37a', rarity: 'common' as Rarity },
  { id: 'gold', name: 'Gold Ring', style: 'ring', c1: '#ffe39a', c2: '#a3741a', rarity: 'rare' as Rarity },
  { id: 'ocean', name: 'Ocean', style: 'ring', c1: '#8fd8ff', c2: '#1d4fa3', rarity: 'rare' as Rarity },
  { id: 'rosegold', name: 'Rose Gold', style: 'ring', c1: '#ffd0c2', c2: '#b4646a', rarity: 'rare' as Rarity },
  { id: 'jade', name: 'Jade Ring', style: 'ring', c1: '#b7ffcf', c2: '#2a6e4f', rarity: 'rare' as Rarity },
  { id: 'arch', name: 'Mahal Arch', style: 'arch', c1: '#ffe39a', c2: '#7a5a14', rarity: 'epic' as Rarity },
  { id: 'petal', name: 'Lotus Petals', style: 'petal', c1: '#ffb3d1', c2: '#8f1d55', rarity: 'epic' as Rarity },
  { id: 'spark', name: 'Sparkler', style: 'spark', c1: '#fff1a0', c2: '#ff8a00', rarity: 'epic' as Rarity },
  { id: 'aurora', name: 'Aurora', style: 'aurora', c1: '#7fffd4', c2: '#8a5cff', rarity: 'epic' as Rarity },
  { id: 'flame', name: 'Flame', style: 'spark', c1: '#ffd37a', c2: '#d4140f', rarity: 'legendary' as Rarity },
  { id: 'peacockf', name: 'Peacock Crown', style: 'petal', c1: '#7cf2c8', c2: '#0b4f8f', rarity: 'legendary' as Rarity },
  { id: 'diamond', name: 'Diamond Cut', style: 'gem', c1: '#e6f3ff', c2: '#4a7bd1', rarity: 'legendary' as Rarity },
  { id: 'galaxy', name: 'Galaxy', style: 'aurora', c1: '#ff7ae6', c2: '#2b1a7a', rarity: 'legendary' as Rarity },
];

export const EMOTES = [
  { id: 'gg', text: 'GG!', icon: '🤝', rarity: 'common' as Rarity },
  { id: 'nice', text: 'Shabash!', icon: '👏', rarity: 'common' as Rarity },
  { id: 'think', text: 'Hmm...', icon: '🤔', rarity: 'common' as Rarity },
  { id: 'hurry', text: 'Jaldi!', icon: '⏳', rarity: 'common' as Rarity },
  { id: 'cool', text: 'Too easy', icon: '😎', rarity: 'rare' as Rarity },
  { id: 'fire', text: 'On fire!', icon: '🔥', rarity: 'rare' as Rarity },
  { id: 'lol', text: 'Haha', icon: '😂', rarity: 'rare' as Rarity },
  { id: 'pray', text: 'Bachao!', icon: '🙏', rarity: 'rare' as Rarity },
  { id: 'king', text: 'Raja!', icon: '👑', rarity: 'epic' as Rarity },
  { id: 'boom', text: 'Boom!', icon: '💥', rarity: 'epic' as Rarity },
  { id: 'chai', text: 'Chai break?', icon: '☕', rarity: 'epic' as Rarity },
  { id: 'rocket', text: 'To the moon', icon: '🚀', rarity: 'legendary' as Rarity },
];

/** The four free emotes everyone has. */
export const FREE_EMOTES = ['gg', 'nice', 'think', 'hurry'];

const items: Item[] = [];

// card backs: 8 patterns x 8 palettes = 64
const PATTERN_RARITY: Record<string, Rarity> = {
  jali: 'common', chevron: 'common', waves: 'common', stars: 'rare', mosaic: 'rare', lotus: 'epic', mandala: 'epic', sunburst: 'legendary',
};
for (const pat of PATTERNS) {
  for (const pal of PALETTES) {
    let rarity = PATTERN_RARITY[pat.id];
    if (pal.id === 'onyx' && rarity === 'common') rarity = 'rare';
    items.push({ id: `back.${pat.id}.${pal.id}`, kind: 'back', name: `${pal.name} ${pat.name}`, rarity, price: RARITY_PRICE[rarity], p: { pattern: pat.id, palette: pal.id } });
  }
}
// tables: 8 felts x 3 rims = 24
for (const f of FELTS) {
  for (const r of RIMS) {
    const rarity: Rarity = r.id === 'teak' ? 'common' : r.id === 'gold' ? 'rare' : 'epic';
    items.push({ id: `table.${f.id}.${r.id}`, kind: 'table', name: `${f.name} · ${r.name}`, rarity, price: RARITY_PRICE[rarity], p: { felt: f.id, rim: r.id } });
  }
}
for (const f of FACES) items.push({ id: `face.${f.id}`, kind: 'face', name: f.name, rarity: f.rarity, price: RARITY_PRICE[f.rarity], p: { face: f.id } });
for (const f of FRAMES) items.push({ id: `frame.${f.id}`, kind: 'frame', name: f.name, rarity: f.rarity, price: RARITY_PRICE[f.rarity], p: { style: f.style, c1: f.c1, c2: f.c2 } });
for (const e of EMOTES) items.push({ id: `emote.${e.id}`, kind: 'emote', name: `${e.icon} ${e.text}`, rarity: e.rarity, price: Math.round(RARITY_PRICE[e.rarity] / 2), p: { icon: e.icon, text: e.text } });

// prizes that can only be won in tournaments
const EXCLUSIVE: Item[] = [
  { id: 'frame.weekly', kind: 'frame', name: 'Weekly Champion', rarity: 'exclusive', price: 0, source: 'Win a Weekly Tournament', p: { style: 'crown', c1: '#ffe39a', c2: '#c0302a' } },
  { id: 'frame.grand', kind: 'frame', name: 'Grand Champion', rarity: 'exclusive', price: 0, source: 'Win the Monthly Grand Finale', p: { style: 'crown', c1: '#fff6c9', c2: '#7d2fc0' } },
  { id: 'back.grand.royal', kind: 'back', name: 'Grand Finale Seal', rarity: 'exclusive', price: 0, source: 'Reach the Grand Finale final table', p: { pattern: 'seal', palette: 'royal' } },
  { id: 'table.grand.gold', kind: 'table', name: 'Finale Hall', rarity: 'exclusive', price: 0, source: 'Play in a Monthly Grand Finale', p: { felt: 'plum', rim: 'gold', special: 'finale' } },
  { id: 'back.mega.onyx', kind: 'back', name: 'Mega Championship', rarity: 'exclusive', price: 0, source: 'Take part in the Yearly Mega Championship', p: { pattern: 'seal', palette: 'onyx' } },
  { id: 'frame.mega', kind: 'frame', name: 'Mega Legend', rarity: 'exclusive', price: 0, source: 'Win the Yearly Mega Championship', p: { style: 'crown', c1: '#e6f3ff', c2: '#0d0e12' } },
  { id: 'emote.trophy', kind: 'emote', name: '🏆 Champion!', rarity: 'exclusive', price: 0, source: 'Win any tournament', p: { icon: '🏆', text: 'Champion!' } },
];
items.push(...EXCLUSIVE);

export const CATALOG: Item[] = items;
export const ITEM: Record<string, Item> = Object.fromEntries(items.map((i) => [i.id, i]));

/** What every new player owns and wears. */
export const DEFAULT_EQUIP: Record<Kind, string> = {
  back: 'back.jali.royal',
  table: 'table.green.teak',
  face: 'face.classic',
  frame: 'frame.plain',
  emote: 'emote.gg',
};
export const STARTER_ITEMS = [
  'back.jali.royal', 'table.green.teak', 'face.classic', 'face.four', 'frame.plain', ...FREE_EMOTES.map((e) => `emote.${e}`),
];

export const EQUIP_SLOTS: Kind[] = ['back', 'table', 'face', 'frame'];
