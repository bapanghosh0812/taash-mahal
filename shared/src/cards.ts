/**
 * A card is a number 0..51.
 * suit = floor(card / 13): 0 spades, 1 hearts, 2 clubs, 3 diamonds
 * rank = card % 13 + 2: 2..14 (11 J, 12 Q, 13 K, 14 A)
 */
export type Card = number;
export type Suit = 0 | 1 | 2 | 3;

export const SPADES: Suit = 0;
export const HEARTS: Suit = 1;
export const CLUBS: Suit = 2;
export const DIAMONDS: Suit = 3;

export const SUIT_SYMBOL = ['♠', '♥', '♣', '♦'] as const;
export const SUIT_NAME = ['Spades', 'Hearts', 'Clubs', 'Diamonds'] as const;
export const RANK_LABEL: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

export const suitOf = (c: Card): Suit => Math.floor(c / 13) as Suit;
export const rankOf = (c: Card): number => (c % 13) + 2;
export const makeCard = (suit: Suit, rank: number): Card => suit * 13 + (rank - 2);
export const isRed = (c: Card): boolean => suitOf(c) === HEARTS || suitOf(c) === DIAMONDS;
export const cardLabel = (c: Card): string => RANK_LABEL[rankOf(c)] + SUIT_SYMBOL[suitOf(c)];
export const isCard = (x: unknown): x is Card => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 52;

export const fullDeck = (): Card[] => Array.from({ length: 52 }, (_, i) => i);

/** Display order in a hand: spades, hearts, clubs, diamonds (alternating colours), high to low. */
export function sortHand(hand: Card[]): Card[] {
  return [...hand].sort((a, b) => (suitOf(a) - suitOf(b)) || (rankOf(b) - rankOf(a)));
}
