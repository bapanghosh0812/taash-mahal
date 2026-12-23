import { createPublicKey, verify } from 'node:crypto';
import { CONFIG } from './config';

/**
 * Checks a CrazyGames user token (RS256 JWT signed by CrazyGames).
 * Returns the CrazyGames user id and name, or null when the token is not valid.
 */
let key: { pem: string; at: number } | null = null;

async function publicKey(): Promise<string | null> {
  if (key && Date.now() - key.at < 3_600_000) return key.pem;
  try {
    const r = await fetch(CONFIG.crazyKeyUrl, { signal: AbortSignal.timeout(5_000) });
    const j = (await r.json()) as { publicKey?: string };
    if (!j.publicKey) return key?.pem ?? null;
    key = { pem: j.publicKey, at: Date.now() };
    return key.pem;
  } catch {
    return key?.pem ?? null;
  }
}

export async function verifyCrazyToken(tok: unknown): Promise<{ id: string; name: string } | null> {
  if (typeof tok !== 'string' || tok.length > 4_000) return null;
  const parts = tok.split('.');
  if (parts.length !== 3) return null;
  const pem = await publicKey();
  if (!pem) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    if (header.alg !== 'RS256') return null;
    const ok = verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), createPublicKey(pem), Buffer.from(parts[2], 'base64url'));
    if (!ok) return null;
    const body = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    if (body.exp && body.exp * 1000 < Date.now()) return null;
    if (!body.userId) return null;
    return { id: String(body.userId), name: String(body.username ?? '') };
  } catch {
    return null;
  }
}
