import type { ComponentChildren } from 'preact';
import { CardSvg } from '../ui/bits';
import { tr } from '../i18n';
import { RANK1 } from './say';
import { bestAs, compareHands, handRank, type TPVariant } from '../../../shared/src/games/teenpatti';
import { evaluateBest } from '../../../shared/src/games/poker';

/** Hands said the way a person would say them ("pair of K"), and why one beats the other. */
const R = (r: number) => RANK1[r];
const c = (r: number, s: number) => s * 13 + r - 2;

/* ---------- Teen Patti ---------- */
export const tpName = (rank: number): string => ['', tr('High card', 'High card'), 'Pair', tr('Colour', 'Color'), 'Sequence', 'Pure sequence', 'Trail'][rank];
const seqText = (v: number) => (v === 15 ? 'A-K-Q' : v === 14 ? 'A-2-3' : `${R(v)}-${R(v - 1)}-${R(v - 2)}`);
export function tpSay(cards: number[], v: TPVariant = 'classic', wild: number | null = null): string {
  const h = handRank(bestAs(cards, v, wild)); const s = h.score;
  return h.rank === 6 ? tr(`Trail of ${R(s[0])}`, `${R(s[0])} ka trail`) : h.rank === 5 ? `Pure sequence ${seqText(s[0])}` : h.rank === 4 ? `Sequence ${seqText(s[0])}` : h.rank === 3 ? tr(`Colour, ${R(s[0])} high`, `Color, ${R(s[0])} bada`) : h.rank === 2 ? tr(`Pair of ${R(s[0])}`, `${R(s[0])} ki jodi`) : tr(`High card ${R(s[0])}`, `High card ${R(s[0])}`);
}
export function tpWhy(win: number[], lose: number[], v: TPVariant = 'classic', wild: number | null = null): string {
  const a = bestAs(win, v, wild), b = bestAs(lose, v, wild); const x = handRank(a), y = handRank(b); const A = tpSay(win, v, wild), B = tpSay(lose, v, wild); const low = v === 'muflis' ? tr(' (Muflis: the lowest hand wins)', ' (Muflis: sabse chhota haath jeetta hai)') : '';
  if (compareHands(a, b) === 0) return tr(`Both hands are equal (${A}), so the player who asked for the show loses`, `Dono barabar (${A}), aise mein show maangne wala haarta hai`);
  if (x.rank !== y.rank) return tr(`${A} beats ${B}`, `${A}, ${B} se bada hai`) + low;
  const i = x.score.findIndex((q, k) => q !== y.score[k]); if (x.rank >= 4 && x.rank < 6) return tr(`Both have a ${tpName(x.rank).toLowerCase()}: ${seqText(x.score[0])} is higher than ${seqText(y.score[0])}`, `Dono ka ${tpName(x.rank)}: ${seqText(x.score[0])}, ${seqText(y.score[0])} se bada`) + low;
  return (x.rank === 1 ? tr(`Neither has a pair: ${R(x.score[i])} is higher than ${R(y.score[i])}`, `Kisi ki jodi nahi: ${R(x.score[i])}, ${R(y.score[i])} se bada`) : tr(`Both have a ${tpName(x.rank).toLowerCase()}: ${R(x.score[i])} is higher than ${R(y.score[i])}`, `Dono ka ${tpName(x.rank)}: ${R(x.score[i])}, ${R(y.score[i])} se bada`)) + low;
}

/* ---------- Poker ---------- */
export const pkName = (cat: number): string => ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush', 'Royal flush'][cat];
const ranks = (score: number): number[] => { const o: number[] = []; let x = score; for (let i = 0; i < 5; i++) { o.unshift(x % 15); x = Math.floor(x / 15); } return o; };
export function pkSay(cards: number[]): string {
  const h = evaluateBest(cards), s = ranks(h.score);
  switch (h.cat) {
    case 0: return `High card ${R(s[0])}`; case 1: return tr(`Pair of ${R(s[0])}`, `${R(s[0])} ki jodi`); case 2: return tr(`Two pair, ${R(s[0])} and ${R(s[1])}`, `Do jodi, ${R(s[0])} aur ${R(s[1])}`);
    case 3: return tr(`Three ${R(s[0])}s`, `Teen ${R(s[0])}`); case 4: return tr(`Straight up to ${R(s[0])}`, `Straight, ${R(s[0])} tak`); case 5: return tr(`Flush, ${R(s[0])} high`, `Flush, ${R(s[0])} bada`);
    case 6: return tr(`Full house, ${R(s[0])} over ${R(s[1])}`, `Full house, teen ${R(s[0])} do ${R(s[1])}`); case 7: return tr(`Four ${R(s[0])}s`, `Chaaron ${R(s[0])}`); case 8: return tr(`Straight flush up to ${R(s[0])}`, `Straight flush, ${R(s[0])} tak`); default: return 'Royal flush';
  }
}
export function pkWhy(win: number[], lose: number[]): string {
  const x = evaluateBest(win), y = evaluateBest(lose), A = pkSay(win), B = pkSay(lose); if (x.score === y.score) return tr(`Both have the same hand (${A}), so they share the pot`, `Dono ka haath barabar (${A}), isliye pot aadha aadha`);
  if (x.cat !== y.cat) return tr(`${A} beats ${B}`, `${A}, ${B} se bada hai`); const a = ranks(x.score), b = ranks(y.score); const i = a.findIndex((q, k) => q !== b[k]);
  return tr(`Both have ${pkName(x.cat).toLowerCase()}: ${R(a[i])} is higher than ${R(b[i])}`, `Dono ka ${pkName(x.cat)}: ${R(a[i])}, ${R(b[i])} se bada`);
}

/* ---------- which hand is bigger: the ladder ---------- */
interface Rung { name: string; cards: number[]; note: string }
const TP: () => Rung[] = () => [
  { name: 'Trail', cards: [c(14, 0), c(14, 1), c(14, 2)], note: tr('Three cards of one rank', 'Teenon patte ek jaise') },
  { name: 'Pure sequence', cards: [c(10, 1), c(11, 1), c(12, 1)], note: tr('Three in a row, one suit', 'Teen lagataar, ek hi color') },
  { name: 'Sequence', cards: [c(7, 0), c(8, 1), c(9, 3)], note: tr('Three in a row, any suits', 'Teen lagataar, color alag chalega') },
  { name: tr('Colour', 'Color'), cards: [c(13, 3), c(9, 3), c(4, 3)], note: tr('Three of one suit', 'Teenon ek hi color') },
  { name: 'Pair', cards: [c(12, 0), c(12, 1), c(6, 2)], note: tr('Two cards of one rank', 'Do patte ek jaise') },
  { name: 'High card', cards: [c(14, 2), c(9, 1), c(5, 0)], note: tr('Nothing else: the biggest card counts', 'Kuch nahi bana: sabse bada patta ginta hai') },
];
const PK: () => Rung[] = () => [
  { name: 'Royal flush', cards: [c(10, 1), c(11, 1), c(12, 1), c(13, 1), c(14, 1)], note: tr('10 to Ace, one suit', '10 se A tak, ek hi color') },
  { name: 'Straight flush', cards: [c(5, 0), c(6, 0), c(7, 0), c(8, 0), c(9, 0)], note: tr('Five in a row, one suit', 'Paanch lagataar, ek hi color') },
  { name: 'Four of a kind', cards: [c(9, 0), c(9, 1), c(9, 2), c(9, 3), c(13, 1)], note: tr('Four of one rank', 'Chaar ek jaise') },
  { name: 'Full house', cards: [c(13, 0), c(13, 1), c(13, 2), c(4, 0), c(4, 3)], note: tr('Three of one rank and two of another', 'Teen ek jaise aur do ek jaise') },
  { name: 'Flush', cards: [c(2, 3), c(6, 3), c(9, 3), c(11, 3), c(13, 3)], note: tr('Five of one suit', 'Paanchon ek hi color') },
  { name: 'Straight', cards: [c(6, 0), c(7, 3), c(8, 2), c(9, 1), c(10, 0)], note: tr('Five in a row', 'Paanch lagataar') },
  { name: 'Three of a kind', cards: [c(8, 0), c(8, 1), c(8, 2), c(13, 3), c(3, 0)], note: tr('Three of one rank', 'Teen ek jaise') },
  { name: 'Two pair', cards: [c(12, 0), c(12, 1), c(5, 2), c(5, 3), c(9, 0)], note: tr('Two and two', 'Do do ki do jodi') },
  { name: 'Pair', cards: [c(11, 0), c(11, 1), c(3, 2), c(8, 3), c(13, 0)], note: tr('Two of one rank', 'Do ek jaise') },
  { name: 'High card', cards: [c(14, 0), c(3, 1), c(6, 2), c(9, 3), c(11, 0)], note: tr('Nothing else: the biggest card counts', 'Kuch nahi bana: sabse bada patta ginta hai') },
];
/** All hands from the biggest down, with an example of each, and a mark on the one the player holds now. */
export function Ladder({ kind, mine, foot }: { kind: 'tp' | 'pk'; mine: number | null; foot?: ComponentChildren }) {
  const l = (kind === 'tp' ? TP : PK)();
  return (
    <div class={'ladder ' + kind}>
      <p class="center">{tr('The biggest hand is at the top. Any hand beats everything under it.', 'Sabse upar sabse bada. Har haath apne neeche wale sab ko harata hai.')}</p>
      <ol>{l.map((x, i) => { const at = kind === 'tp' ? 6 - i : 9 - i; return <li class={mine === at ? 'mine' : ''} key={x.name}><span class="ld-c">{x.cards.map((q) => <CardSvg card={q} />)}</span><span class="ld-t"><b>{x.name}</b><small>{x.note}</small></span>{mine === at && <em>{tr('Yours now', 'Abhi tumhara')}</em>}</li>; })}</ol>
      {foot && <p class="small center">{foot}</p>}
    </div>
  );
}
