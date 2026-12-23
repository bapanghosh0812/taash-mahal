/**
 * Meld search for Indian 13-card Rummy.
 *
 * Card ids: 0..103 are normal cards from two decks (face = id % 52, see ../cards.ts), 104 and 105 are
 * printed jokers. Every card whose rank equals `wildRank` is a wild joker (14 = aces wild).
 *
 * bestMelds() finds the arrangement with the fewest points under Points Rummy counting:
 *  - with a pure sequence and at least two sequences, every card in a valid meld counts 0;
 *  - with a pure sequence but no second sequence, only the sequence counts 0;
 *  - with no pure sequence, every card counts.
 * Jokers always count 0 and the total is capped at 80.
 *
 * The search runs in two phases. Phase 1 picks any set of disjoint pure sequences (wild cards may sit in
 * their natural place there). Phase 2 covers the rest with impure sequences and sets. In phase 2 a joker
 * is only ever placed where no natural card is left (swapping a natural and a joker between two phase-2
 * melds never changes the score), and jokers are only added to reach a valid length; spare jokers are
 * attached to a meld at the end. Both keep the search small while staying exact.
 */

export const PRINTED_JOKERS = [104, 105] as const;
export const MAX_POINTS = 80;

export interface MeldResult {
  groups: number[][];
  deadwood: number[];
  points: number;
  valid: boolean;
}

export type MeldKind = 'pure' | 'seq' | 'set';

const faceRank = (face: number) => (face % 13) + 2;
/** rank of a sequence position: position 1 is a low ace */
const posRank = (p: number) => (p === 1 ? 14 : p);

export function isPrintedJoker(id: number): boolean {
  return id === 104 || id === 105;
}

/** true for printed jokers and every card of the wild rank */
export function isJoker(id: number, wildRank: number): boolean {
  return id >= 104 || faceRank(id % 52) === wildRank;
}

/** deadwood value of a card: 2-10 face value, J Q K A 10, jokers 0 */
export function cardPoints(id: number, wildRank: number): number {
  if (isJoker(id, wildRank)) return 0;
  const r = faceRank(id % 52);
  return r >= 11 ? 10 : r;
}

/** wild rank for a turned-up wild-joker card (a printed joker makes aces wild) */
export function wildRankOf(wildCard: number): number {
  return wildCard >= 104 ? 14 : faceRank(wildCard % 52);
}

/** What kind of meld a group is, or null if it is not a valid meld. */
export function meldKind(group: number[], wildRank: number): MeldKind | null {
  const n = group.length;
  if (n < 3 || n > 13) return null;
  if (new Set(group).size !== n) return null;
  // pure sequence: no printed jokers, one suit, consecutive natural ranks (wild cards in their natural place)
  if (group.every((c) => c < 104)) {
    const suits = new Set(group.map((c) => Math.floor((c % 52) / 13)));
    if (suits.size === 1) {
      const ranks = group.map((c) => faceRank(c % 52));
      for (const aceLow of [false, true]) {
        const ps = ranks.map((r) => (aceLow && r === 14 ? 1 : r)).sort((a, b) => a - b);
        let ok = true;
        for (let i = 1; i < n; i++) if (ps[i] !== ps[i - 1] + 1) { ok = false; break; }
        if (ok) return 'pure';
      }
    }
  }
  const nat = group.filter((c) => !isJoker(c, wildRank));
  const jokers = n - nat.length;
  if (nat.length === 0) return 'seq'; // jokers alone can stand for any run
  // impure sequence
  const suits = new Set(nat.map((c) => Math.floor((c % 52) / 13)));
  if (suits.size === 1 && jokers > 0) {
    const ranks = nat.map((c) => faceRank(c % 52));
    if (new Set(ranks).size === ranks.length) {
      for (const aceLow of [false, true]) {
        const ps = ranks.map((r) => (aceLow && r === 14 ? 1 : r));
        const mx = Math.max(...ps);
        const mn = Math.min(...ps);
        const loFrom = Math.max(1, mx - n + 1);
        if (mx - mn + 1 <= n && loFrom <= mn && loFrom + n - 1 <= 14) return 'seq';
      }
    }
  }
  // set
  if (n <= 4) {
    const ranks = new Set(nat.map((c) => faceRank(c % 52)));
    const ss = nat.map((c) => Math.floor((c % 52) / 13));
    if (ranks.size === 1 && new Set(ss).size === ss.length) return 'set';
  }
  return null;
}

interface Phase2Meld {
  seq: boolean;
  /** faces in order; -1 = a joker */
  slots: number[];
}

interface PureSeq { suit: number; lo: number; hi: number }

/** Best arrangement of a hand (any size up to 14). See the file comment for the counting rules. */
export function bestMelds(hand: number[], wildRank: number): MeldResult {
  const counts = new Array<number>(52).fill(0);
  const wildCount = new Array<number>(52).fill(0); // wild cards by face (usable naturally in pure sequences)
  const idsByFace: number[][] = Array.from({ length: 52 }, () => []);
  const wildIdsByFace: number[][] = Array.from({ length: 52 }, () => []);
  const printed: number[] = [];
  let total = 0;
  let jokerTotal = 0;
  for (const id of hand) {
    if (id >= 104) { printed.push(id); jokerTotal++; continue; }
    const f = id % 52;
    if (faceRank(f) === wildRank) { wildCount[f]++; wildIdsByFace[f].push(id); jokerTotal++; continue; }
    counts[f]++;
    idsByFace[f].push(id);
    total += cardPoints(id, wildRank);
  }
  const totalCapped = Math.min(total, MAX_POINTS);

  // ---- phase 1 candidates: every pure sequence the hand can make
  const cands: PureSeq[] = [];
  const avail = (suit: number, p: number) => {
    const f = suit * 13 + posRank(p) - 2;
    return counts[f] > 0 || wildCount[f] > 0;
  };
  for (let suit = 0; suit < 4; suit++) {
    for (let lo = 1; lo <= 12; lo++) {
      if (!avail(suit, lo)) continue;
      for (let hi = lo + 1; hi <= 14; hi++) {
        if (lo === 1 && hi === 14) break;
        if (!avail(suit, hi)) break;
        if (hi - lo >= 2) cands.push({ suit, lo, hi });
      }
    }
  }

  let bestKey = Infinity;
  let bestP: PureSeq[] = [];
  let bestM: Phase2Meld[] = [];
  let bestPts = totalCapped;
  let bestValid = false;
  const P: PureSeq[] = [];
  const M: Phase2Meld[] = [];
  let display = false; // no pure sequence possible: arrange to show the fewest loose cards

  const leaf = (J: number, dwPts: number, dwCnt: number, setPts: number, impureSeqs: number, setRoom: number) => {
    const pc = P.length;
    if (impureSeqs === 0 && J >= 3) impureSeqs = 1; // spare jokers make a run of their own
    let pts: number;
    if (display) pts = Math.min(dwPts, MAX_POINTS);
    else if (pc >= 1 && pc + impureSeqs >= 2) pts = Math.min(dwPts, MAX_POINTS);
    else if (pc >= 1) pts = Math.min(dwPts + setPts, MAX_POINTS);
    else pts = totalCapped;
    let loose = 0;
    if (J > 0 && !(impureSeqs > 0 || J >= 3 || pc >= 2)) loose = Math.max(0, J - setRoom);
    const key = pts * 100 + dwCnt + loose;
    if (key < bestKey) {
      bestKey = key;
      bestP = P.map((x) => ({ ...x }));
      bestM = M.map((m) => ({ seq: m.seq, slots: [...m.slots] }));
      bestPts = display ? totalCapped : pts;
      bestValid = !display && pc >= 1 && pc + impureSeqs >= 2 && dwCnt + loose === 0;
    }
  };

  const seen: number[] = [];
  const phase2 = (i: number, J: number, dwPts: number, dwCnt: number, setPts: number, impureSeqs: number, setRoom: number) => {
    if (bestKey === 0) return;
    if (Math.min(dwPts, MAX_POINTS) * 100 + dwCnt >= bestKey) return;
    while (i < 52 && counts[i] === 0) i++;
    if (i === 52) { leaf(J, dwPts, dwCnt, setPts, impureSeqs, setRoom); return; }
    const f = i;
    const suit = Math.floor(f / 13);
    const r = faceRank(f);
    const val = r >= 11 ? 10 : r;
    counts[f]--;

    // impure sequences containing f (at least one joker)
    if (J > 0) {
      const base = suit * 13 - 2;
      const nat = (p: number) => counts[base + posRank(p)] > 0;
      const mark = seen.length;
      const anchors = r === 14 ? [14, 1] : [r];
      for (const a of anchors) {
        let missL = 0;
        for (let lo = a; lo >= 1 && a - lo <= 12; lo--) {
          if (lo < a && !nat(lo)) missL++;
          if (missL > J) break;
          let miss = missL;
          for (let hi = a; hi <= 14; hi++) {
            if (lo === 1 && hi === 14) break;
            if (hi > a && !nat(hi)) miss++;
            if (miss > J) break;
            const len = hi - lo + 1;
            if (len < 3 || miss === 0) continue;
            if (len > 3 && ((lo !== a && !nat(lo)) || (hi !== a && !nat(hi)))) continue;
            // dedupe by the naturals used and the jokers needed
            let mask = 0;
            for (let p = lo; p <= hi; p++) if (p === a || nat(p)) mask |= 1 << posRank(p);
            const key = mask * 16 + miss;
            let dup = false;
            for (let q = mark; q < seen.length; q++) if (seen[q] === key) { dup = true; break; }
            if (dup) continue;
            seen.push(key);
            const slots: number[] = [];
            for (let p = lo; p <= hi; p++) {
              if (p === a) slots.push(f);
              else if (nat(p)) slots.push(base + posRank(p));
              else slots.push(-1);
            }
            for (const x of slots) if (x >= 0 && x !== f) counts[x]--;
            M.push({ seq: true, slots });
            phase2(i, J - miss, dwPts, dwCnt, setPts, impureSeqs + 1, setRoom);
            M.pop();
            for (const x of slots) if (x >= 0 && x !== f) counts[x]++;
            if (bestKey === 0) break;
          }
        }
      }
      seen.length = mark;
    }

    // sets containing f with later suits
    const others: number[] = [];
    for (let t = 0; t < 4; t++) if (t !== suit && counts[t * 13 + r - 2] > 0) others.push(t * 13 + r - 2);
    const nO = others.length;
    for (let m = (1 << nO) - 1; m >= 1 && bestKey !== 0; m--) {
      const chosen: number[] = [f];
      for (let b = 0; b < nO; b++) if (m & (1 << b)) chosen.push(others[b]);
      const n = chosen.length;
      const k = Math.max(0, 3 - n);
      if (k > J) continue;
      for (const x of chosen) if (x !== f) counts[x]--;
      const slots = [...chosen];
      for (let q = 0; q < k; q++) slots.push(-1);
      M.push({ seq: false, slots });
      phase2(i, J - k, dwPts, dwCnt, setPts + val * n, impureSeqs, setRoom + (4 - n - k));
      M.pop();
      for (const x of chosen) if (x !== f) counts[x]++;
    }

    // f stays loose
    phase2(i, J, dwPts + val, dwCnt + 1, setPts, impureSeqs, setRoom);
    counts[f]++;
  };

  const phase1 = (j: number, J: number) => {
    for (let c = j; c < cands.length && bestKey !== 0; c++) {
      const { suit, lo, hi } = cands[c];
      let ok = true;
      for (let p = lo; p <= hi; p++) {
        const fc = suit * 13 + posRank(p) - 2;
        if (counts[fc] <= 0 && wildCount[fc] <= 0) { ok = false; break; }
      }
      if (!ok) continue;
      let usedWild = 0;
      for (let p = lo; p <= hi; p++) {
        const fc = suit * 13 + posRank(p) - 2;
        if (faceRank(fc) === wildRank) { wildCount[fc]--; usedWild++; } else counts[fc]--;
      }
      P.push(cands[c]);
      phase1(c, J - usedWild);
      P.pop();
      for (let p = lo; p <= hi; p++) {
        const fc = suit * 13 + posRank(p) - 2;
        if (faceRank(fc) === wildRank) wildCount[fc]++; else counts[fc]++;
      }
    }
    if (P.length > 0 && bestKey !== 0) phase2(0, J, 0, 0, 0, 0, 0);
  };

  if (cands.length > 0) phase1(0, jokerTotal);
  if (bestKey === Infinity) {
    display = true;
    phase2(0, jokerTotal, 0, 0, 0, 0, 0);
  }

  // ---- rebuild card ids from the best descriptors
  const faceIds = idsByFace.map((a) => [...a]);
  const wildIds = wildIdsByFace.map((a) => [...a]);
  const pure: number[][] = [];
  for (const { suit, lo, hi } of bestP) {
    const g: number[] = [];
    for (let p = lo; p <= hi; p++) {
      const fc = suit * 13 + posRank(p) - 2;
      g.push(faceRank(fc) === wildRank ? wildIds[fc].pop()! : faceIds[fc].pop()!);
    }
    pure.push(g);
  }
  const jokerPool: number[] = [...printed];
  for (const a of wildIds) jokerPool.push(...a);
  const seqs: number[][] = [];
  const sets: number[][] = [];
  for (const m of bestM) {
    const g = m.slots.map((x) => (x < 0 ? jokerPool.pop()! : faceIds[x].pop()!));
    (m.seq ? seqs : sets).push(g);
  }
  // spare jokers join a meld where they keep it valid
  if (jokerPool.length > 0) {
    if (seqs.length > 0) {
      for (const j of jokerPool.splice(0)) {
        const g = seqs.find((s) => s.length < 13);
        if (g) g.push(j); else jokerPool.push(j);
      }
    } else if (jokerPool.length >= 3) {
      seqs.push(jokerPool.splice(0));
    } else if (pure.length >= 2) {
      const g = pure.pop()!;
      g.push(...jokerPool.splice(0));
      seqs.push(g);
    } else {
      for (const g of sets) while (g.length < 4 && jokerPool.length > 0) g.push(jokerPool.pop()!);
    }
  }
  const deadwood: number[] = [...jokerPool];
  for (const a of faceIds) deadwood.push(...a);
  deadwood.sort((x, y) => x - y);
  return { groups: [...pure, ...seqs, ...sets], deadwood, points: bestPts, valid: bestValid };
}
