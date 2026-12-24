# Taash Mahal

Eight Indian card and board games at a real 3D table, in the browser: **Callbreak, Rummy, Teen Patti, Hold'em Poker,
29, Ludo, Rangoli** (an original colour-matching card game) and **Solitaire**. Each game is played in its own Indian
village or city, with lifelike players, on a phone or a computer, in Hinglish or English.

![The lobby in Kolkata](docs/lobby.jpg)

| | |
| --- | --- |
| ![Callbreak in Bishnupur](docs/callbreak.jpg) | ![29 in Kolkata](docs/twentynine.jpg) |
| ![Rangoli in Varanasi](docs/rangoli.jpg) | <img src="docs/rummy-phone.jpg" alt="Rummy on a phone, in Alappuzha" height="380"> |

- **Real multiplayer:** a Node.js server owns the shuffle, the rules, the timers and the coins. The browser only shows the game.
- **Easy to follow:** a board over the table says who did what, who won and why. Four speeds, a guided first game for every game, results that wait for a tap.
- **Provably fair:** every deal can be replayed and checked after the game, and no player's browser ever receives another player's cards.
- **A whole game around the tables:** ranks, missions, trophies, a 129-item shop, private tables, a weekly Cup, a monthly Grand Finale and a yearly Mega Championship.
- **Coins are for play only.** They cannot be bought, sold or cashed out.

Built with TypeScript, Three.js, Preact, Node.js, WebSockets and PostgreSQL.

## Try it in two minutes

Needs [Node.js 22](https://nodejs.org) or newer. No database and no server: you play against the computer.

```bash
npm --prefix client install
npm run play
```

The game opens at http://localhost:5173. Private tables and tournaments need the server below.

## Folders

| Folder | What is in it |
| --- | --- |
| `shared/` | Code used by both sides: the eight game modules in `shared/src/games/` (rules, computer players, per-seat views), payouts, ranks, coin economy, cosmetics catalog, missions, trophies, tournament brackets, message types |
| `server/` | Node.js game server: accounts, coin ledger, tables, matchmaking, bots, private tables, tournaments, anti-cheat, admin page |
| `client/` | The game in the browser. `three/stage.ts` is the live 3D table (cards, chips, dice, people, light); `boards/<game>.tsx` says where each game's pieces lie and shows its controls; `screens/` are the lobby pages. Cards are drawn in code, sounds are made in code. On a phone, `phone.css` gives a simpler screen: one line on top, big cards, the rest in the menu |
| `tools/` | A small script for the server: switches the nightly report on |
| `docs/` | The pictures on this page |

## The nine places

Each game has a home, and each stake is a time of day there: Subah, Dopahar, Shaam, Raat and Jashn.

| Place | Game | Place | Game |
| --- | --- | --- | --- |
| Bishnupur | Callbreak | Khuri | Ludo |
| Kolkata | 29 | Varanasi | Rangoli |
| Alappuzha | Rummy | Darjeeling | Solitaire |
| Mumbai | Hold'em Poker | Agra | Tournaments |
| Jaipur | Teen Patti | | |

`client/public/plates/` holds the finished pictures: full size for computers, `-p` cut for upright phones, `-s` for weak devices.
Everyone at the tables is an invented person. What was used and under which licence is in `LICENCES.md`.

## Clear play and extras

| Where | What |
| --- | --- |
| `shared/src/pace.ts` | The four speeds (one move at a time, relaxed, normal, fast). Relaxed is the default. The same timing is used by the browser host and the server |
| `client/src/ui/caller.tsx` | The board over the table: who did what, who won, why, whose turn. A finished round waits for a tap (`GoOn`) |
| `client/src/learn.tsx` | The guided first game for each of the eight games |
| `client/src/khaas/` | The extras behind the star button. One file per family: `tricks` (Callbreak, 29), `bets` (Teen Patti, Poker), `rummy`, `race` (Ludo, Rangoli), `solo` (Solitaire), and `common` for what every game has (computer level, take back, same cards again, daily deal, album, records) |
| `client/src/words.ts`, `i18n.ts` | Hinglish and English. Every text a player sees goes through `tr()` or `w()` |

Tools that would be unfair against other people (take back, same cards again, everyone's cards, winning chance) work only at free practice tables: `free(t)` in `khaas/core.tsx` checks it, and the server never sends the hidden cards anyway.

## Run it with the server

Needs Node.js 22 and PostgreSQL 16.

```bash
# one time: create the database
psql -U postgres -c "CREATE USER taash WITH PASSWORD 'taash_dev' CREATEDB;"
psql -U postgres -c "CREATE DATABASE taash OWNER taash;"

npm install
npm --prefix server install
npm --prefix client install

npm run dev:server        # game server on :8787 (tables are created on first start)
npm run dev:client        # in a second terminal: the game on http://localhost:5173
```

The admin page is at http://localhost:8787/admin (start the server with `ADMIN_TOKEN=some-secret`).
## Demo Live URL:- https://preview-play.taashmahal.workers.dev/

## Tests

```bash
npm test
```

Runs the rules of all eight games (150 checks and 2,000 full bot games) and the extras (13 checks), then starts a real server and checks: a full public game with
correct payouts, the fair-shuffle proof, that other players' cards are never sent, that illegal moves are refused,
reconnect, private tables, shop/daily/missions, and a weekly tournament played to a winner.

## Builds

Put the address of your game server in `client/.env.local` first:

```
VITE_SERVER_URL=wss://YOUR-SERVER-DOMAIN
```

```bash
npm --prefix client run build          # -> client/dist          for your own site
npm --prefix client run build:site     # -> client/dist-site     the game's page on Cloudflare; without VITE_SERVER_URL it plays against the computer
npm --prefix client run build:poki     # -> client/dist-poki     for Poki
npm --prefix client run build:gamepix  # -> client/dist-gamepix  for GamePix
npm --prefix client run build:y8       # -> client/dist-y8       for Y8; needs VITE_Y8_APP_ID and VITE_Y8_GAME_ID in client/.env.y8.local
npm --prefix client run build:crazy    # -> client/dist-crazy    for CrazyGames
npm --prefix client run build:offline  # -> client/dist-offline  against the computer, no server
```

The portal builds add that portal's SDK script and play against the computer. `client/src/portal.ts` says which games, places and people each portal gets; `client/gamepix/` holds the pictures that only GamePix uses. The first table needs about 5 MB (code, fonts, one place, the people sitting there); other places load when someone goes there.

## The web page on Cloudflare

`client/wrangler.jsonc` describes the page: only finished files, so visits are free and need no server. Cloudflare builds it from this
repository on every push to `main` (root folder `client`, build command `npm run build:site`, deploy command `npx wrangler deploy`).
When the game server runs, add `VITE_SERVER_URL` to the build variables there and build again: cups, private tables and the world list then appear.

## Put the server online

One small Linux server (2 vCPU, 4 GB) with Docker is enough to start:

```bash
cp .env.example .env          # set DB_PASSWORD, ADMIN_TOKEN, ALLOWED_ORIGINS, DOMAIN
docker compose up -d --build
```

This starts the database, the game server, HTTPS for your domain (so the game can use `wss://`) and a nightly copy of the
database in `backups/`, one file for each day of the week. Point the domain at the machine before the first start. Poki asks for a privacy statement when a game
uses its own server: it is served at `https://YOUR-SERVER-DOMAIN/privacy`.

## The daily report

Every night, just after 12 (IST), the server mails its owner a PDF about the day that ended: how many people came and how long they
stayed, the busiest hours, each game's players, time and finished games, phone or computer, where visits came from, and who came back.

- `server/src/count.ts` counts, `server/src/report/` makes the PDF (no extra package), puts the main numbers into a designed mail (`mail.ts`) and sends it. The page tells the server only how many
  seconds each game was in use (`client/src/count.ts`); portal builds do not contain that code, so portal players are not in the report.
- Mail goes through [Resend](https://resend.com) (free up to 3,000 mails a month). Without a domain of your own it can send to one address only: the one the Resend
  account was opened with, and from Resend's own test address (the name shown is Taash Mahal). With a domain of your own, verify it there and set
  `REPORT_FROM=Taash Mahal <report@your-domain>`. Make an API key with "Sending access" there, then run this on the server and paste the key when it asks:

```bash
sh tools/report-mail.sh
```

- The admin page opens the report of any day, and can mail it at once.
- To see how many people one of your own links brings, add `?utm_source=instagram` (or `whatsapp`, `youtube` and so on) to it.

## Fair play and anti-cheat

- Every shuffle and dice roll comes from one secret 256-bit key per table (HMAC-SHA256 counter generator, no modulo bias). Players get `sha256(key)` when the game starts and the key when it ends, and the full move log is stored, so any game can be replayed and checked (shield icon at the table).
- Each browser only ever receives what its seat may know (its own cards; a Teen Patti sideshow only to the two players in it). Every move is checked on the server against the rules; illegal moves are refused and logged.
- Turn timers run on the server. Two missed turns hand the seat to the computer until the player returns.
- One session per account; message rate limits; message size limit; allowed-origin check.
- Players from the same network are never seated together at public tables. Pairs that keep sitting together are flagged.
- Coins only move through the server ledger (every change is a row in `ledger`). Coins cannot be sent between players.
  Private tables give no coins or rank, so friends cannot pass coins to each other.
- Bots are labelled "AI", decide only from their own seat's view, and never change the deal or anyone's cards.
- Callbreak: when you play only with computer players, you may ask for new cards once a round, before your bid. Never at tables with other people.

## Tournaments

| | Weekly Cup | Grand Finale (monthly) | Mega Championship (yearly) |
| --- | --- | --- | --- |
| When (IST) | Sunday 8 PM | last Sunday 9 PM | 31 December 7 PM |
| Entry | 5,000 coins | 1,00,000 coins | free |
| Who | everyone | Master rank and above | Weekly and Grand Finale winners of the year |
| Size | up to 256 | up to 50 | up to 512 |

The server builds the rounds for however many players register (for example 50 → 13 tables → 4 tables → final;
12 → 3 tables → 2 tables → final). Empty seats get bots, and bots never advance. Fewer than 2 players: cancelled and refunded.
The yearly winner's special prize is set on the admin page and stays hidden until you tick "Revealed".

## Coins by game

| Game | Seats | How a coin table pays |
| --- | --- | --- |
| Callbreak, Rummy, Ludo, Rangoli | 4 | 1st 2.4× entry, 2nd 1.2× |
| 29 | 4 (2 teams) | each winner 1.8× entry |
| Teen Patti, Hold'em | 5 | entry becomes chips; you keep what you end with, 5% taken from profit only |
| Solitaire | 1 | free; a win pays 150 (Draw 1) or 300 (Draw 3), up to 10 times a day |

Tournaments use Callbreak. Private tables are free for every game except Solitaire and pay no coins.

## Adding another game

Write a module in `shared/src/games/` that follows `types.ts` (init, step, act, advance, view, bot, result), add it to
`games/index.ts`, write its tests, and add a board in `client/src/boards/`. Tables, matchmaking, coins, ranks, missions,
fair-play proof and the result screen work for it with no other change.

## Licence

Copyright (c) 2026 Bapan Ghosh. All rights reserved. You may read this code and run it on your own computer to try it;
anything more needs written permission. See [LICENSE](LICENSE). Libraries, fonts and the base body mesh keep their own
licences, listed in [LICENCES.md](LICENCES.md).
