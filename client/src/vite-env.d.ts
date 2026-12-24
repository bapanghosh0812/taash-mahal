/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_PLATFORM?: string;
  readonly VITE_SERVER_URL?: string;
  readonly VITE_PREVIEW?: string;
  /** set by `build:site` when there is no VITE_SERVER_URL */
  readonly VITE_ALONE?: string;
  /** from the Y8 developer portal, SDK Initialization tab of the game */
  readonly VITE_Y8_APP_ID?: string;
  readonly VITE_Y8_GAME_ID?: string;
  /** '1' once CrazyGames has switched ads on for the game (Full Launch) */
  readonly VITE_CRAZY_ADS?: string;
}
