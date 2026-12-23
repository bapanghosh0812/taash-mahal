import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { Rng } from '../../shared/src/games/types';

/**
 * Secure, replayable randomness for one match.
 * A 256-bit secret key is made when the table starts; every shuffle and dice roll comes from
 * HMAC-SHA256(key, counter). Players see sha256(key) at the start and the key at the end, so
 * the server cannot change the randomness during the game, and the match log can be replayed.
 */
export class FairRng implements Rng {
  readonly key = randomBytes(32);
  readonly commit = createHash('sha256').update(this.key).digest('hex');
  private counter = 0;
  private buf = Buffer.alloc(0);
  private pos = 0;

  private u32(): number {
    if (this.pos + 4 > this.buf.length) {
      this.buf = createHmac('sha256', this.key).update(String(this.counter++)).digest();
      this.pos = 0;
    }
    const v = this.buf.readUInt32BE(this.pos);
    this.pos += 4;
    return v;
  }

  /** uniform in [0, n) without modulo bias */
  int(n: number): number {
    if (!Number.isInteger(n) || n <= 0) throw new Error('bad range');
    const limit = Math.floor(0x100000000 / n) * n;
    for (;;) {
      const v = this.u32();
      if (v < limit) return v % n;
    }
  }

  get keyHex(): string { return this.key.toString('hex'); }
}
