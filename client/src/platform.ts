/** One small wrapper over the Poki and CrazyGames SDKs, so game code is the same on every portal. */

export type PlatformId = 'web' | 'poki' | 'crazy';
const ID: PlatformId = (import.meta.env.VITE_PLATFORM as PlatformId) || 'web';

interface PokiSDKType {
  init(): Promise<void>;
  gameLoadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  commercialBreak(onStart?: () => void): Promise<void>;
  rewardedBreak(o?: { size?: string; onStart?: () => void }): Promise<boolean>;
}
interface CrazyCallbacks { adStarted?: () => void; adFinished?: () => void; adError?: (e: unknown) => void }
interface CrazySDKType {
  init(): Promise<void>;
  game: { gameplayStart(): void; gameplayStop(): void; loadingStart(): void; loadingStop(): void; happytime(): void; inviteLink?(p: Record<string, string>): string };
  ad: { requestAd(kind: 'midgame' | 'rewarded', cb: CrazyCallbacks): void };
  user?: { isUserAccountAvailable?: boolean; getUserToken?(): Promise<string>; getUser?(): Promise<unknown> };
}
const w = window as unknown as { PokiSDK?: PokiSDKType; CrazyGames?: { SDK: CrazySDKType } };

class Platform {
  readonly id = ID;
  private playing = false;
  /** called with true while an ad runs: the game mutes */
  onAd: ((running: boolean) => void) | null = null;

  async init(): Promise<void> {
    try {
      if (ID === 'poki' && w.PokiSDK) await w.PokiSDK.init();
      if (ID === 'crazy' && w.CrazyGames) { await w.CrazyGames.SDK.init(); w.CrazyGames.SDK.game.loadingStart(); }
    } catch { /* the game must start even when the SDK cannot (ad blockers) */ }
  }

  loadingFinished(): void {
    try {
      if (ID === 'poki') w.PokiSDK?.gameLoadingFinished();
      if (ID === 'crazy') w.CrazyGames?.SDK.game.loadingStop();
    } catch { /* ignore */ }
  }

  gameplayStart(): void {
    if (this.playing) return;
    this.playing = true;
    try {
      if (ID === 'poki') w.PokiSDK?.gameplayStart();
      if (ID === 'crazy') w.CrazyGames?.SDK.game.gameplayStart();
    } catch { /* ignore */ }
  }

  gameplayStop(): void {
    if (!this.playing) return;
    this.playing = false;
    try {
      if (ID === 'poki') w.PokiSDK?.gameplayStop();
      if (ID === 'crazy') w.CrazyGames?.SDK.game.gameplayStop();
    } catch { /* ignore */ }
  }

  happy(): void { try { if (ID === 'crazy') w.CrazyGames?.SDK.game.happytime(); } catch { /* ignore */ } }

  /** CrazyGames account token, if the player is signed in there. */
  async userToken(): Promise<string | null> {
    try {
      const u = w.CrazyGames?.SDK.user;
      if (ID === 'crazy' && u?.isUserAccountAvailable && u.getUserToken) return await u.getUserToken();
    } catch { /* not signed in */ }
    return null;
  }

  /** Ad between games, at a natural break. */
  async midgameAd(): Promise<void> {
    try {
      if (ID === 'poki' && w.PokiSDK) await w.PokiSDK.commercialBreak(() => this.onAd?.(true));
      else if (ID === 'crazy' && w.CrazyGames) await new Promise<void>((r) => w.CrazyGames!.SDK.ad.requestAd('midgame', { adStarted: () => this.onAd?.(true), adFinished: () => r(), adError: () => r() }));
    } catch { /* ignore */ }
    this.onAd?.(false);
  }

  /** Rewarded ad. Resolves true when the player watched it (always true on the plain web build). */
  async rewardedAd(): Promise<boolean> {
    try {
      if (ID === 'poki' && w.PokiSDK) { const ok = await w.PokiSDK.rewardedBreak({ onStart: () => this.onAd?.(true) }); this.onAd?.(false); return ok; }
      if (ID === 'crazy' && w.CrazyGames) {
        return await new Promise<boolean>((r) => w.CrazyGames!.SDK.ad.requestAd('rewarded', {
          adStarted: () => this.onAd?.(true), adFinished: () => { this.onAd?.(false); r(true); }, adError: () => { this.onAd?.(false); r(false); },
        }));
      }
    } catch { this.onAd?.(false); return false; }
    return true;
  }

  /** Link that opens the game at a private table (CrazyGames builds it inside their page). */
  inviteLink(code: string): string {
    try { if (ID === 'crazy' && w.CrazyGames?.SDK.game.inviteLink) return w.CrazyGames.SDK.game.inviteLink({ table: code }); } catch { /* ignore */ }
    const u = new URL(location.href);
    u.search = '';
    u.searchParams.set('table', code);
    return u.toString();
  }
}

export const platform = new Platform();
