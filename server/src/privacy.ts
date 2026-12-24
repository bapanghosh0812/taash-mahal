import { CONFIG } from './config';

/** Privacy statement (Poki asks for one when a game talks to its own server). Served at /privacy. */
export const PRIVACY_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${CONFIG.gameName} · Privacy</title><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:30px auto;padding:0 16px;line-height:1.55;color:#222}h1{font-size:1.5rem}</style></head><body>
<h1>${CONFIG.gameName} privacy statement</h1>
<p>${CONFIG.gameName} is an online card game. To run multiplayer games we use our own game server.</p>
<h2>What we store</h2>
<ul>
<li>A random player ID and a secret key kept in your browser, so the game remembers your progress. No email, phone number or real name is asked for.</li>
<li>The player name and avatar you choose, your coins, items, rank, game results and tournament entries.</li>
<li>Your network (IP) address and the time you played, used to stop cheating and abuse (for example, to keep players from the same network off the same table).</li>
<li>On the game's own web page: when you visit and for how long, which of the games you play, whether you use a phone, a tablet or a computer, and which
well-known site you came from (for example Google or Instagram). We count this to see how many people play and what they like. The daily summary
made from it has only totals: no player names, network addresses or places.</li>
<li>On CrazyGames, if you are signed in there, your CrazyGames user ID and username, so your progress follows your account.</li>
</ul>
<h2>What we do not do</h2>
<ul><li>We do not sell your data or use it for advertising. The counting is our own: no outside analytics company receives anything. Ads in the game are shown by the game portal (Poki or CrazyGames) under their own privacy policies.</li>
<li>Coins and items have no money value and cannot be bought, sold or cashed out.</li></ul>
<h2>How long we keep it</h2>
<p>Game data is kept while your account is in use. Fair-play logs and visit counts are kept for up to 12 months.</p>
<h2>Your choices</h2>
<p>You can ask us to delete your game data by contacting the developer through the game portal's developer page. Clearing your browser storage removes the key that links you to your guest progress.</p>
</body></html>`;
