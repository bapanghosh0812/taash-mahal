/** Daily missions and lifetime achievements. Counters come from the server only. */

export interface Stats {
  games: number;
  wins: number;
  seconds: number;
  tricks: number;
  roundsPlayed: number;
  bidsMade: number;
  bigBidsMade: number; // bid 6 or more and made it
  eightsMade: number;
  aceTricks: number;
  trumpTricks: number;
  sweeps: number; // all 13 tricks in a round
  emotes: number;
  coinsSpent: number;
  coinsWon: number;
  bestStreak: number;
  bestTier: number;
  tourneyPlayed: number;
  tourneyFinals: number;
  weeklyWins: number;
  grandWins: number;
  megaPlayed: number;
  megaWins: number;
  privateGames: number;
  handsWon: number;
  captures: number;
  /** games and wins per game id */
  per: Record<string, { g: number; w: number }>;
}

export const emptyStats = (): Stats => ({
  games: 0, wins: 0, seconds: 0, tricks: 0, roundsPlayed: 0, bidsMade: 0, bigBidsMade: 0, eightsMade: 0,
  aceTricks: 0, trumpTricks: 0, sweeps: 0, emotes: 0, coinsSpent: 0, coinsWon: 0, bestStreak: 0, bestTier: 0,
  tourneyPlayed: 0, tourneyFinals: 0, weeklyWins: 0, grandWins: 0, megaPlayed: 0, megaWins: 0, privateGames: 0,
  handsWon: 0, captures: 0, per: {},
});

/** What one finished match adds, used for missions and stats. */
export type Delta = Partial<Record<MissionMetric, number>>;

export type MissionMetric =
  | 'games' | 'wins' | 'top2' | 'tricks' | 'bidsMade' | 'bigBidsMade' | 'aceTricks' | 'trumpTricks'
  | 'highTable' | 'emotes' | 'privateGames' | 'roundsPlayed' | 'handsWon' | 'captures'
  | 'win:callbreak' | 'win:rummy' | 'win:teenpatti' | 'win:poker' | 'win:twentynine' | 'win:ludo' | 'win:rangoli' | 'win:solitaire';

export interface MissionDef { id: string; metric: MissionMetric; target: number; reward: number; text: string; tier: 0 | 1 | 2 }

export const MISSIONS: MissionDef[] = [
  { id: 'play3', metric: 'games', target: 3, reward: 400, text: 'Play 3 games (any game)', tier: 0 },
  { id: 'rounds10', metric: 'roundsPlayed', target: 10, reward: 450, text: 'Play 10 rounds of Callbreak', tier: 0 },
  { id: 'tricks25', metric: 'tricks', target: 25, reward: 500, text: 'Win 25 tricks in Callbreak or 29', tier: 0 },
  { id: 'aces4', metric: 'aceTricks', target: 4, reward: 500, text: 'Win 4 Callbreak tricks with an Ace', tier: 0 },
  { id: 'emote', metric: 'emotes', target: 3, reward: 250, text: 'Send 3 emotes', tier: 0 },
  { id: 'cap3', metric: 'captures', target: 3, reward: 450, text: 'Capture 3 tokens in Ludo', tier: 0 },
  { id: 'sol1', metric: 'win:solitaire', target: 1, reward: 400, text: 'Win a game of Solitaire', tier: 0 },
  { id: 'play5', metric: 'games', target: 5, reward: 700, text: 'Play 5 games (any game)', tier: 1 },
  { id: 'win1', metric: 'wins', target: 1, reward: 600, text: 'Finish 1st in any game', tier: 1 },
  { id: 'top2x3', metric: 'top2', target: 3, reward: 900, text: 'Finish in the top 2 three times', tier: 1 },
  { id: 'bids5', metric: 'bidsMade', target: 5, reward: 600, text: 'Make your Callbreak bid 5 times', tier: 1 },
  { id: 'trump5', metric: 'trumpTricks', target: 5, reward: 600, text: 'Cut with a spade 5 times in Callbreak', tier: 1 },
  { id: 'hands3', metric: 'handsWon', target: 3, reward: 800, text: 'Win 3 hands of Teen Patti or Poker', tier: 1 },
  { id: 'ludo1', metric: 'win:ludo', target: 1, reward: 800, text: 'Win a game of Ludo', tier: 1 },
  { id: 'rangoli1', metric: 'win:rangoli', target: 1, reward: 800, text: 'Win a game of Rangoli', tier: 1 },
  { id: 'friends', metric: 'privateGames', target: 1, reward: 500, text: 'Play a private table with friends', tier: 1 },
  { id: 'win3', metric: 'wins', target: 3, reward: 1_500, text: 'Finish 1st in 3 games', tier: 2 },
  { id: 'bigbid', metric: 'bigBidsMade', target: 1, reward: 1_000, text: 'Bid 6 or more in Callbreak and make it', tier: 2 },
  { id: 'hightable', metric: 'highTable', target: 2, reward: 1_200, text: 'Play 2 games at a Shaam table or higher', tier: 2 },
  { id: 'rummy1', metric: 'win:rummy', target: 1, reward: 1_200, text: 'Win a game of Rummy', tier: 2 },
  { id: 'poker1', metric: 'win:poker', target: 1, reward: 1_200, text: "Finish 1st at a Hold'em table", tier: 2 },
  { id: 'tp1', metric: 'win:teenpatti', target: 1, reward: 1_200, text: 'Finish 1st at a Teen Patti table', tier: 2 },
  { id: 'twentynine1', metric: 'win:twentynine', target: 1, reward: 1_200, text: 'Win a game of 29 with your partner', tier: 2 },
  { id: 'cb1', metric: 'win:callbreak', target: 1, reward: 1_000, text: 'Win a game of Callbreak', tier: 2 },
];

/** Three missions per day: one easy, one medium, one hard. Same for a player all day. */
export function missionsFor(playerId: string, day: string): MissionDef[] {
  const pick = (tier: number, salt: string) => {
    const pool = MISSIONS.filter((m) => m.tier === tier);
    return pool[hash(playerId + day + salt) % pool.length];
  };
  return [pick(0, 'a'), pick(1, 'b'), pick(2, 'c')];
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export interface AchDef { id: string; name: string; text: string; reward: number; check: (s: Stats, owned: number) => boolean; icon: string; group: 'play' | 'skill' | 'collect' | 'tourney' }

export const ACHIEVEMENTS: AchDef[] = [
  { id: 'first_game', name: 'First Hand', text: 'Play your first game', reward: 200, icon: '🃏', group: 'play', check: (s) => s.games >= 1 },
  { id: 'games50', name: 'Regular', text: 'Play 50 games', reward: 2_000, icon: '🪑', group: 'play', check: (s) => s.games >= 50 },
  { id: 'games500', name: 'Table Legend', text: 'Play 500 games', reward: 15_000, icon: '🏛️', group: 'play', check: (s) => s.games >= 500 },
  { id: 'first_win', name: 'First Victory', text: 'Finish 1st in a game', reward: 500, icon: '🥇', group: 'play', check: (s) => s.wins >= 1 },
  { id: 'wins25', name: 'Winner', text: 'Finish 1st 25 times', reward: 4_000, icon: '🏅', group: 'play', check: (s) => s.wins >= 25 },
  { id: 'wins250', name: 'Champion of Tables', text: 'Finish 1st 250 times', reward: 30_000, icon: '👑', group: 'play', check: (s) => s.wins >= 250 },
  { id: 'tricks500', name: 'Trick Taker', text: 'Win 500 tricks', reward: 3_000, icon: '✋', group: 'skill', check: (s) => s.tricks >= 500 },
  { id: 'bigbid', name: 'Bold Call', text: 'Bid 6 or more and make it', reward: 1_500, icon: '🎯', group: 'skill', check: (s) => s.bigBidsMade >= 1 },
  { id: 'eight', name: 'Call of Eight', text: 'Bid 8 and make it', reward: 8_000, icon: '💎', group: 'skill', check: (s) => s.eightsMade >= 1 },
  { id: 'sweep', name: 'Clean Sweep', text: 'Win all 13 tricks in a round', reward: 50_000, icon: '🌪️', group: 'skill', check: (s) => s.sweeps >= 1 },
  { id: 'trump100', name: 'Spade Master', text: 'Cut with a spade 100 times', reward: 4_000, icon: '♠️', group: 'skill', check: (s) => s.trumpTricks >= 100 },
  { id: 'streak7', name: 'Loyal Guest', text: 'Claim the daily bonus 7 days in a row', reward: 3_000, icon: '📅', group: 'play', check: (s) => s.bestStreak >= 7 },
  { id: 'collect10', name: 'Collector', text: 'Own 20 items', reward: 3_000, icon: '🧺', group: 'collect', check: (_s, o) => o >= 20 },
  { id: 'collect50', name: 'Curator', text: 'Own 50 items', reward: 15_000, icon: '🖼️', group: 'collect', check: (_s, o) => o >= 50 },
  { id: 'collect100', name: 'Royal Treasury', text: 'Own 100 items', reward: 60_000, icon: '💰', group: 'collect', check: (_s, o) => o >= 100 },
  { id: 'gold', name: 'Golden', text: 'Reach Gold rank', reward: 2_000, icon: '🟡', group: 'skill', check: (s) => s.bestTier >= 2 },
  { id: 'diamond', name: 'Diamond Mind', text: 'Reach Diamond rank', reward: 10_000, icon: '🔷', group: 'skill', check: (s) => s.bestTier >= 4 },
  { id: 'master', name: 'Certified Master', text: 'Reach Master rank and unlock the Grand Finale', reward: 25_000, icon: '🟣', group: 'skill', check: (s) => s.bestTier >= 5 },
  { id: 'gm', name: 'Grandmaster', text: 'Reach Grandmaster rank', reward: 75_000, icon: '🔥', group: 'skill', check: (s) => s.bestTier >= 6 },
  { id: 'friends', name: 'Adda Host', text: 'Play 10 private games', reward: 2_500, icon: '🫂', group: 'play', check: (s) => s.privateGames >= 10 },
  { id: 'variety', name: 'All-rounder', text: 'Win at all 8 games', reward: 40_000, icon: '🎲', group: 'skill', check: (s) => ['callbreak', 'rummy', 'teenpatti', 'poker', 'twentynine', 'ludo', 'rangoli', 'solitaire'].every((g) => (s.per?.[g]?.w ?? 0) > 0) },
  { id: 'explorer', name: 'Explorer', text: 'Play all 8 games', reward: 5_000, icon: '🧭', group: 'play', check: (s) => Object.keys(s.per ?? {}).length >= 8 },
  { id: 'hands25', name: 'Big Pots', text: 'Win 25 hands of Teen Patti or Poker', reward: 6_000, icon: '💠', group: 'skill', check: (s) => (s.handsWon ?? 0) >= 25 },
  { id: 'captures50', name: 'Ludo Hunter', text: 'Capture 50 tokens in Ludo', reward: 5_000, icon: '🎯', group: 'skill', check: (s) => (s.captures ?? 0) >= 50 },
  { id: 'sol10', name: 'Patience', text: 'Win 10 games of Solitaire', reward: 4_000, icon: '🃏', group: 'skill', check: (s) => (s.per?.solitaire?.w ?? 0) >= 10 },
  { id: 'rummy10', name: 'Rummy Royalty', text: 'Win 10 games of Rummy', reward: 8_000, icon: '👑', group: 'skill', check: (s) => (s.per?.rummy?.w ?? 0) >= 10 },
  { id: 't_first', name: 'Contender', text: 'Play in a tournament', reward: 1_000, icon: '🎟️', group: 'tourney', check: (s) => s.tourneyPlayed >= 1 },
  { id: 't_final', name: 'Finalist', text: 'Reach a tournament final table', reward: 5_000, icon: '🎖️', group: 'tourney', check: (s) => s.tourneyFinals >= 1 },
  { id: 't_weekly', name: 'Weekly Champion', text: 'Win a Weekly Tournament', reward: 10_000, icon: '🏆', group: 'tourney', check: (s) => s.weeklyWins >= 1 },
  { id: 't_grand', name: 'Grand Champion', text: 'Win the Monthly Grand Finale', reward: 0, icon: '🏰', group: 'tourney', check: (s) => s.grandWins >= 1 },
  { id: 't_mega', name: 'Mega Qualifier', text: 'Play the Yearly Mega Championship', reward: 0, icon: '🌟', group: 'tourney', check: (s) => s.megaPlayed >= 1 },
  { id: 't_megawin', name: 'Mega Legend', text: 'Win the Yearly Mega Championship', reward: 0, icon: '🪐', group: 'tourney', check: (s) => s.megaWins >= 1 },
];
