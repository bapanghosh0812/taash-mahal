/** Suit shapes drawn in a 100x100 box, so they look the same on every device (no emoji or font glyphs). */
export const SUIT_PATH: string[] = [
  // spade
  'M50 4C36 22 6 38 6 61c0 15 12 25 25 25 8 0 13-3 16-8-1 8-5 14-13 19h32c-8-5-12-11-13-19 3 5 8 8 16 8 13 0 25-10 25-25C94 38 64 22 50 4z',
  // heart
  'M50 92C33 77 5 60 5 34 5 18 17 7 31 7c9 0 15 5 19 12 4-7 10-12 19-12 14 0 26 11 26 27 0 26-28 43-45 58z',
  // club
  'M50 6c-11 0-20 9-20 20 0 5 2 9 4 12-3-1-6-2-9-2C14 36 5 45 5 56s9 20 20 20c8 0 14-4 18-10-1 12-5 20-13 27h40c-8-7-12-15-13-27 4 6 10 10 18 10 11 0 20-9 20-20s-9-20-20-20c-3 0-6 1-9 2 2-3 4-7 4-12 0-11-9-20-20-20z',
  // diamond
  'M50 3C61 20 74 36 90 50 74 64 61 80 50 97 39 80 26 64 10 50 26 36 39 20 50 3z',
];

export const suitSvg = (suit: number, color: string, size = 100) =>
  `<svg viewBox="0 0 100 100" width="${size}" height="${size}"><path d="${SUIT_PATH[suit]}" fill="${color}"/></svg>`;
