import { createHash, randomBytes, randomInt } from 'node:crypto';
import { CONFIG } from './config';
import { MAX_NAME } from '../../shared/src/economy';

export const now = () => Date.now();
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const uid = () => crypto.randomUUID();

/** Calendar day (YYYY-MM-DD) in the game's time zone (IST by default). */
export function dayKey(t = Date.now()): string {
  return new Date(t + CONFIG.tzOffsetMin * 60_000).toISOString().slice(0, 10);
}

export function yesterdayKey(t = Date.now()): string {
  return dayKey(t - 86_400_000);
}

/** Six letters and digits without look-alikes, for private table codes. */
export function joinCode(): string {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += a[randomInt(a.length)];
  return s;
}

const ADJ = ['Lucky', 'Royal', 'Swift', 'Clever', 'Brave', 'Silent', 'Golden', 'Mighty', 'Sly', 'Happy', 'Cosmic', 'Spicy', 'Calm', 'Wild', 'Sharp', 'Noble'];
const NOUN = ['Tiger', 'Peacock', 'Falcon', 'Cobra', 'Elephant', 'Lion', 'Mango', 'Raja', 'Rani', 'Panther', 'Monsoon', 'Comet', 'Lotus', 'Wizard', 'Ace', 'Joker'];
export const guestName = () => `${ADJ[randomInt(ADJ.length)]}${NOUN[randomInt(NOUN.length)]}${randomInt(10, 999)}`;

// a short block list; real moderation can replace this later
const BLOCKED = ['fuck', 'shit', 'bitch', 'cunt', 'nigg', 'rape', 'porn', 'sex', 'chut', 'chod', 'bhosd', 'madarc', 'behenc', 'lund', 'gaand', 'randi', 'harami', 'kutt', 'admin', 'moderator', 'support', 'official'];

/** Cleans a player name; returns null when it is not allowed. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.normalize('NFKC').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim();
  if (s.length < 3 || s.length > MAX_NAME) return null;
  const flat = s.toLowerCase().replace(/[^a-z]/g, '').replace(/0/g, 'o').replace(/1/g, 'i');
  if (BLOCKED.some((b) => flat.includes(b))) return null;
  return s;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
