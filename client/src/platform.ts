/** One small wrapper over the portals' SDKs (Poki, CrazyGames, GamePix, Y8), so game code is the same everywhere. */

export type PlatformId = 'web' | 'poki' | 'crazy' | 'gamepix' | 'y8';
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
  user?: { isUserAccountAvailable?: boolean; getUserToken?(): Promise<string>; getUser?(): Promise<unknown>; systemInfo?: { locale?: string } };
}
/** GamePix SDK 3, with its loading and start signals sent by the game ("manual") */
interface GamePixType {
  lifecycle: { loading(percent: number): unknown; loaded(): Promise<unknown>; gameStart(): unknown };
  events: { on(name: 'pause' | 'resume', f: () => void): unknown };
  soundOff?: () => void;
  soundOn?: () => void;
  ads: { interstitial(): Promise<{ success: boolean }>; reward(): Promise<{ success: boolean }> };
  happyMoment(kind?: string): void;
}
interface Y8Ad {
  type: 'start' | 'next' | 'reward'; name: string; beforeAd?: () => void; afterAd?: () => void;
  beforeReward?: (show: () => void) => void; adViewed?: () => void; adDismissed?: () => void; adBreakDone?: (i: { breakStatus?: string }) => void;
}
interface Y8SDKType {
  init(app: { appId: string; autoLogin?: boolean }, ads?: { gameId: string; preloadAdBreaks?: string; sound?: string; onReady?: () => void }): unknown;
  showAd(o: Y8Ad): Promise<unknown>;
  getPlatformLocale?(): Promise<string>;
  onAuth?(f: (user: unknown, error: unknown) => void): void;
}
const w = window as unknown as { PokiSDK?: PokiSDKType; CrazyGames?: { SDK: CrazySDKType }; GamePix?: GamePixType; y8?: { sdk(): Y8SDKType; emitReadyEvent?(): void } };

const Y8_APP = import.meta.env.VITE_Y8_APP_ID ?? '', Y8_GAME = import.meta.env.VITE_Y8_GAME_ID ?? '';
/** GamePix leaves it to the game not to show ads too often: this long between two, and none before the first game */
const GAMEPIX_GAP = 180_000;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

class Platform {
  readonly id = ID;
  /** the player is playing; what the portal was told last */
  private want = false;
  private told = false;
  private everStarted = false;
  private breaking: Promise<void> | null = null;
  private inAd = false;
  /** marks the ad that was asked for as really running */
  private began: (() => void) | null = null;
  private lastAd = 0;
  private y8: Y8SDKType | null = null;
  private ready: Promise<unknown> = Promise.resolve();
  /** called with true while an ad runs or the portal asks for a pause: the game mutes and holds still */
  onAd: ((running: boolean) => void) | null = null;
  /** the portal's own sound button */
  onSound: ((on: boolean) => void) | null = null;
  /** the portal knows the player's language (Y8: the site they came from) */
  onLocale: ((code: string) => void) | null = null;

  async init(): Promise<void> {
    try {
      if (ID === 'poki' && w.PokiSDK) await Promise.race([w.PokiSDK.init(), wait(4000)]);
      if (ID === 'crazy' && w.CrazyGames) { const s = w.CrazyGames.SDK; await Promise.race([s.init().then(() => { s.game.loadingStart(); const l = s.user?.systemInfo?.locale; if (l) this.onLocale?.(l); }), wait(4000)]); }
      if (ID === 'gamepix' && w.GamePix) {
        w.GamePix.events.on('pause', () => { this.began?.(); this.onAd?.(true); });
        w.GamePix.events.on('resume', () => this.onAd?.(false));
        w.GamePix.lifecycle.loading(10);
        // the player's own sound button asks for these two as plain functions
        w.GamePix.soundOff = () => this.onSound?.(false);
        w.GamePix.soundOn = () => this.onSound?.(true);
      }
      if (ID === 'y8' && Y8_APP) this.startY8();
    } catch { /* the game must start even when the SDK cannot (ad blockers) */ }
  }

  /** The Y8 script loads beside the game and says when it is ready. The game never waits for it. */
  private startY8(): void {
    addEventListener('y8sdk.ready', () => {
      if (this.y8) return;
      try {
        this.y8 = w.y8!.sdk();
        void this.y8.init({ appId: Y8_APP, autoLogin: true }, { gameId: Y8_GAME, preloadAdBreaks: 'on', sound: 'on' });
        this.y8.onAuth?.(() => {});   // the game needs no account: whoever plays, plays
        void this.y8.getPlatformLocale?.().then((l) => this.onLocale?.(l)).catch(() => {});
      } catch { this.y8 = null; }
    });
    w.y8?.emitReadyEvent?.();
  }

  loading(percent: number): void { try { if (ID === 'gamepix') w.GamePix?.lifecycle.loading(Math.round(percent)); } catch { /* ignore */ } }

  loadingFinished(): void {
    try {
      if (ID === 'poki') w.PokiSDK?.gameLoadingFinished();
      if (ID === 'crazy') w.CrazyGames?.SDK.game.loadingStop();
      if (ID === 'gamepix' && w.GamePix) { w.GamePix.lifecycle.loading(100); this.ready = Promise.race([Promise.resolve(w.GamePix.lifecycle.loaded()).catch(() => {}), wait(5000)]); }
    } catch { /* ignore */ }
  }

  gameplayStart(): void { this.want = true; this.tell(); }
  gameplayStop(): void { this.want = false; this.tell(); }
  /** Tells the portal when play starts and stops: never the same thing twice, and nothing while an ad runs. */
  private tell(now = this.want): void {
    if (this.inAd || now === this.told) return;
    this.told = now;
    try {
      if (ID === 'poki') { if (now) w.PokiSDK?.gameplayStart(); else w.PokiSDK?.gameplayStop(); }
      if (ID === 'crazy') { if (now) w.CrazyGames?.SDK.game.gameplayStart(); else w.CrazyGames?.SDK.game.gameplayStop(); }
      if (ID === 'gamepix' && now && !this.everStarted) { this.everStarted = true; w.GamePix?.lifecycle.gameStart(); }
    } catch { /* ignore */ }
  }

  happy(): void { try { if (ID === 'crazy') w.CrazyGames?.SDK.game.happytime(); if (ID === 'gamepix') w.GamePix?.happyMoment('game_won'); } catch { /* ignore */ } }

  /** CrazyGames account token, if the player is signed in there. */
  async userToken(): Promise<string | null> {
    try {
      const u = w.CrazyGames?.SDK.user;
      if (ID === 'crazy' && u?.isUserAccountAvailable && u.getUserToken) return await u.getUserToken();
    } catch { /* not signed in */ }
    return null;
  }

  /**
   * Runs one ad and comes back when it is over. An ad that does not begin within `quiet` ms is let go,
   * so a blocked or missing ad never keeps the player waiting; one that begins later still pauses the game.
   */
  private async run<T>(ask: (begin: () => void) => Promise<T>, none: T, quiet: number): Promise<T> {
    this.tell(false); this.inAd = true; let begun = false; let i = 0; const t0 = Date.now();
    const begin = this.began = () => { begun = true; this.lastAd = Date.now(); this.onAd?.(true); };
    const off = new Promise<T>((r) => { i = window.setInterval(() => { const ms = Date.now() - t0; if ((!begun && ms > quiet) || ms > 150_000) r(none); }, 200); });
    const ad = ask(begin).catch(() => none).finally(() => this.onAd?.(false));   // also when it began too late and the game had gone on
    try { return await Promise.race([ad, off]); } finally { clearInterval(i); this.began = null; this.inAd = false; this.onAd?.(false); this.tell(); }
  }

  /** Ad at a natural break, always on the way into play: before a game (`start`) or before the next round (`next`). */
  adBreak(kind: 'start' | 'next'): Promise<void> {
    if (this.breaking) return this.breaking;
    if (this.inAd) return Promise.resolve();
    return (this.breaking = this.breakNow(kind).finally(() => { this.breaking = null; }));
  }
  private async breakNow(kind: 'start' | 'next'): Promise<void> {
    if (ID === 'poki' && w.PokiSDK) await this.run((begin) => w.PokiSDK!.commercialBreak(begin), undefined, 6000);
    else if (ID === 'crazy' && w.CrazyGames && import.meta.env.VITE_CRAZY_ADS === '1') await this.run((begin) => new Promise<void>((r) => w.CrazyGames!.SDK.ad.requestAd('midgame', { adStarted: begin, adFinished: () => r(), adError: () => r() })), undefined, 6000);
    else if (ID === 'gamepix' && w.GamePix) {
      if (!this.everStarted || Date.now() - this.lastAd < GAMEPIX_GAP) return;
      await this.ready;
      this.lastAd = Date.now();   // one try in each gap, shown or not
      await this.run(async () => { await w.GamePix!.ads.interstitial(); }, undefined, 6000);
    } else if (ID === 'y8' && this.y8 && Y8_GAME) {
      await this.run((begin) => new Promise<void>((ok, fail) => { this.y8!.showAd({ type: kind, name: kind === 'start' ? 'start-game' : 'next-round', beforeAd: begin, afterAd: () => this.onAd?.(false), adBreakDone: () => ok() }).catch(fail); }), undefined, 3500);
    }
  }

  /** Ad after a game on the pages that keep playing on the server (CrazyGames). */
  async midgameAd(): Promise<void> { if (ID === 'crazy') await this.adBreak('start'); }

  /** Rewarded ad. Resolves true when the player watched it (always true on the plain web build). */
  async rewardedAd(): Promise<boolean> {
    if (ID === 'web') return true;
    if (this.inAd) return false;
    if (ID === 'poki' && w.PokiSDK) return this.run((begin) => w.PokiSDK!.rewardedBreak({ onStart: begin }), false, 8000);
    if (ID === 'crazy' && w.CrazyGames) return this.run((begin) => new Promise<boolean>((r) => w.CrazyGames!.SDK.ad.requestAd('rewarded', { adStarted: begin, adFinished: () => r(true), adError: () => r(false) })), false, 8000);
    if (ID === 'gamepix' && w.GamePix) { await this.ready; return this.run(async () => (await w.GamePix!.ads.reward()).success === true, false, 8000); }
    if (ID === 'y8' && this.y8 && Y8_GAME) return this.run((begin) => new Promise<boolean>((ok, fail) => { let seen = false; this.y8!.showAd({ type: 'reward', name: 'extra-coins', beforeReward: (show) => { begin(); show(); }, beforeAd: begin, afterAd: () => this.onAd?.(false), adViewed: () => { seen = true; }, adDismissed: () => { seen = false; }, adBreakDone: () => ok(seen) }).catch(fail); }), false, 8000);
    return false;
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
