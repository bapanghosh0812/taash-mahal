import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { lastGame, me, pickGame, queue, screen, serverNow, setLastGame, settings, saveSettings, toast } from '../store';
import { act } from '../net';
import { sfx } from '../audio';
import { platform } from '../platform';
import { Avatar, Btn, CoinIcon, Coins, Countdown, Modal, RankBadge, fmt, short } from '../ui/bits';
import { Art, Icon } from '../ui/icons';
import { PlaceBoard } from '../ui/placeboard';
import { bookOf, faceOf } from '../khaas/core';
import { startLearning, startPractice } from '../practice';
import { lessonOf } from '../learn';
import { lang, setLang, tr } from '../i18n';
import { w } from '../words';
import { DAILY_BONUS, PAYOUT, REFILL_BELOW, REFILL_COINS, TABLES, levelFromXp, type TableTier } from '../../../shared/src/economy';
import { GAME_INFO, GAMES, SOLITAIRE_REWARD, VARIANTS, gameInfo, variantOpts } from '../../../shared/src/games';
import type { GameId } from '../../../shared/src/games/types';
import { TIERS, tierIndex, tierOf, tierProgress } from '../../../shared/src/ranks';
import { ALONE, FREE_SEATS, OWN_PAGE, PORTAL, VIDEOS, prizeAt } from '../portal';
import { startDaily } from '../practice';
import { dailyOf } from '../khaas/core';
import { today } from '../khaas/deals';
import type { TourneyView } from '../../../shared/src/protocol';
import { box, clearPieces, stage } from '../three/host';
import { MOOD_OF_LEVEL, PLACES, placeOfGame, photoOf } from '../three/places';
import { lobbyPieces } from '../three/lobbyset';
import { BOARDS } from '../boards';

let dailyShown = false;
/** the journey runs through the places in this order */
const STOPS = GAME_INFO.map((g) => g.id);

/** What the top finisher takes home at a table, by how the game pays. */
export function winUpTo(game: GameId, entry: number): number {
  const kind = GAMES[game].payout;
  if (FREE_SEATS) return prizeAt(TABLES.find((t) => t.entry === entry)?.id ?? '', kind === 'team')[0];
  if (kind === 'team') return Math.round(entry * 1.8);
  if (kind === 'chips') return entry * gameInfo(game).seats;
  return Math.round(entry * PAYOUT[0]);
}
/** the light outside follows the player's own clock */
export const moodNow = () => { const h = new Date().getHours(); return h >= 5 && h < 11 ? 'subah' : h < 16 && h >= 11 ? 'dopahar' : h < 20 && h >= 16 ? 'shaam' : 'raat'; };

/** Shows a game's place behind the lobby and the pages, with a few people waiting at the table. */
export function useBackdrop(game: GameId | null, place: string, dim = false): boolean {
  const st = stage.value; const [ready, setReady] = useState(false); const eq = me.value?.equip as Record<string, string> | undefined;
  useEffect(() => {
    if (!st) return; let off = false; setReady(false); clearPieces(); st.setTurn(-1);
    void (async () => {
      const g = game ?? 'callbreak'; const n = gameInfo(g).seats; const base = PLACES.findIndex((p) => p.id === place) * 3;
      await Promise.all([st.setTable(g, eq?.table ?? 'table.green.teak'), st.setPlace(place), st.setSeats(n === 1 ? [null] : Array.from({ length: n }, (_, i) => (i ? { avatar: base + i } : null)))]).catch((e) => console.warn(e));
      if (off) return; st.setMood(moodNow(), true); st.setDeck(BOARDS[g].deck ?? 'std', faceOf(g, eq?.face ?? 'face.classic'), eq?.back ?? 'back.jali.royal'); st.table.turnBoard(g === 'ludo' ? 3 : 0); st.show(lobbyPieces(g, box.value.tall), true); setReady(true);
    })(); return () => { off = true; };
  }, [st, game, place]);
  useEffect(() => { if (!st) return; const tall = box.value.tall; st.look(dim ? { yaw: .25, dep: 3, dist: 1.12, ey: 0, fov: 0 } : tall ? { yaw: 0, dep: -4, dist: 1.02, ey: -1, fov: 0, sy: box.value.phone ? .16 : .20 } : { yaw: -.06, dep: -4, dist: 1.14, ey: -1.5, fov: -2, sx: .13, sy: .10 }); const i = setInterval(() => { if (!document.hidden) st.idle(); }, 2600); return () => { clearInterval(i); st.look({}); }; }, [st, dim, box.value.tall]);
  return ready;
}

export function Lobby() {
  const m = me.value!;
  const [daily, setDaily] = useState(false);
  const [refill, setRefill] = useState(false);
  const [tourneys, setTourneys] = useState<TourneyView[]>([]);
  const [game, setGame] = useState<GameId>(lastGame.value);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!ALONE) void act<TourneyView[]>('tourney.list').then((t) => t && setTourneys(t)); }, []);
  useEffect(() => { if (m.dailyReady && !dailyShown && m.stats.games > 0) { dailyShown = true; const i = setTimeout(() => { if (!pickGame.value) setDaily(true); }, 900); return () => clearTimeout(i); } }, []);
  const place = placeOfGame(game); const ready = useBackdrop(game, place.id); const info = gameInfo(game);
  const fresh = !settings.value.learned.includes(game);
  /** Play: on a portal a game nobody has played here yet starts at once, at the first table; after that the player chooses. */
  const play = async () => { sfx.click(); setLastGame(game); if (!PORTAL || bookOf(game).played) { pickGame.value = game; return; } const r = game === 'solitaire' ? await act('solo.start', { draw: 1 }) : m.coins >= (FREE_SEATS ? 0 : TABLES[0].entry) ? await act('queue.join', { game, tableId: TABLES[0].id }) : null; if (r === null && screen.value === 'lobby') pickGame.value = game; };
  const go = (g: GameId) => { if (g === game) return; sfx.click(); setLastGame(g); setGame(g); };
  const step = (d: number) => go(STOPS[(STOPS.indexOf(game) + d + STOPS.length) % STOPS.length]);
  useEffect(() => { const el = strip.current?.querySelector('.stop.on') as HTMLElement | null; el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }, [game]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (pickGame.value || daily || refill) return; if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Enter' && document.activeElement === document.body) pickGame.value = game; }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  // swipe across the scene to travel
  const sw = useRef<{ x: number; y: number } | null>(null);

  const lvl = levelFromXp(m.xp);
  const missionsReady = m.missions.filter((x) => !x.claimed && x.progress >= x.target).length;
  const nextT = tourneys.filter((t) => t.status === 'open' || t.status === 'upcoming' || t.status === 'running').sort((a, b) => a.startsAt - b.startsAt)[0];
  const b = box.value; const ph = b.phone;
  const deal = () => { sfx.click(); setLastGame(game); startDaily(game); };

  return (
    <div class={`lobby ${b.tall ? 'tall' : 'wide'} ${b.low ? 'low' : ''}`}>
      <div class={'curtain' + (ready ? ' up' : '')} key={place.id}><img src={photoOf(game)} alt="" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /></div>
      <div class="swipe" onPointerDown={(e) => (sw.current = { x: e.clientX, y: e.clientY })} onPointerUp={(e) => { const s = sw.current; sw.current = null; if (!s) return; const dx = e.clientX - s.x; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.4) step(dx < 0 ? 1 : -1); }} />

      <header class="lb-top">
        <button class="me-chip" onClick={() => { sfx.click(); screen.value = 'profile'; }} aria-label="Your profile">
          <Avatar avatar={m.avatar} frame={m.equip.frame} size={ph ? 38 : b.low ? 44 : 58} />
          <span class="mc-tx"><b>{m.name}</b><span class="mc-lv">{!ph && <i><em style={{ width: `${(lvl.into / lvl.need) * 100}%` }} /></i>}Level {lvl.level}</span></span>
        </button>
        {b.W >= 900 && <button class="rank-chip" onClick={() => { sfx.click(); screen.value = 'leaders'; }}><RankBadge rp={m.rp} /><i class="thin"><em style={{ width: `${tierProgress(m.rp) * 100}%` }} /></i></button>}
        <div class="lb-right">
          <button class="coin-pill" onClick={() => { sfx.click(); setRefill(true); }} aria-label="Get coins"><CoinIcon size={26} /><b>{b.W < 420 ? short(m.coins) : fmt(m.coins)}</b><span class="cp-plus"><Icon name="plus" size={15} /></span></button>
          {!ph && <button class="hbtn lang-b" onClick={() => { sfx.click(); setLang(lang.value === 'hi' ? 'en' : 'hi'); }} aria-label="Language" title="Hinglish / English"><b>{lang.value === 'hi' ? 'हिं' : 'En'}</b></button>}
          {!ph && b.W >= 520 && <button class="hbtn" onClick={() => saveSettings({ sound: !settings.value.sound })} aria-label={settings.value.sound ? 'Mute' : 'Sound on'}><Icon name={settings.value.sound ? 'sound' : 'mute'} /></button>}
          <button class="hbtn" onClick={() => { sfx.click(); screen.value = 'settings'; }} aria-label="Settings"><Icon name="gear" /></button>
        </div>
      </header>

      <section class="here" key={game}>
        {!ph && <PlaceBoard id={place.id} />}
        <h1>{info.name}</h1>
        <p class="here-tag">{w(info.tagline)}</p>
        <p class="here-meta">{info.seats === 1 ? tr('Just you', 'Sirf tum') : tr(`${info.seats} players`, `${info.seats} khiladi`)}, {tr(`about ${GAMES[game].minutes} min`, `lagbhag ${GAMES[game].minutes} min`)}{ph && <>, {place.name}</>}</p>
        <div class="here-go">
          <button class="play-btn" onClick={() => void play()}>{tr('Play', 'Khelo')}</button>
          {fresh && lessonOf(game) && <button class="learn-btn" onClick={() => { sfx.click(); setLastGame(game); startLearning(game, lessonOf(game)!.opts); }}><Icon name="bulb" size={24} /><span>{tr('First time?', 'Pehli baar?')}<b>{tr('Learn by playing', 'Khel ke seekho')}</b></span></button>}
          {ph && !(fresh && lessonOf(game)) && ALONE && <button class="learn-btn" onClick={deal}><Icon name="cards" size={22} /><span><b>{game === 'ludo' ? tr("Today's dice", 'Aaj ke paase') : tr("Today's deal", 'Aaj ki deal')}</b></span></button>}
          {!ph && <button class="hbtn big" aria-label={tr(`How to play ${info.name}`, `${info.name} kaise khelte hain`)} title={tr('How to play', 'Kaise khelte hain')} onClick={() => { sfx.click(); screen.value = 'rules'; }}><Icon name="book" size={26} /></button>}
        </div>
      </section>

      {ALONE && !ph && <aside class="lb-side">
        <button class="ticket" onClick={deal}>
          <Art name="letter" size={64} /><em>{tr('Today', 'Aaj')}</em>
          <span><b>{game === 'ludo' ? tr("Today's dice", 'Aaj ke paase') : tr("Today's deal", 'Aaj ki deal')}</b><small>{dailyOf(game)[today()] ? tr('Played today, try again', 'Aaj khel liya, phir khelo') : tr('The same for everyone today', 'Aaj sabke liye ek jaisi')}</small></span>
        </button>
        <button class="ticket blue" onClick={() => setRefill(true)}>
          <Art name="chest" size={64} /><em>Coins</em>
          <span><b>{tr('Free coins', 'Free coin')}</b><small>{OWN_PAGE || !VIDEOS ? tr('Daily pot and missions', 'Gullak aur mission') : tr('Daily pot, missions and videos', 'Gullak, mission aur video')}</small></span>
        </button>
      </aside>}
      {!ALONE && <aside class="lb-side">
        <button class="ticket" onClick={() => { sfx.click(); screen.value = 'tourneys'; }}>
          <Art name="trophy" size={64} /><em>{nextT?.status === 'running' ? tr('Live cup', 'Live cup') : tr('Cups', 'Cup')}</em>
          <span><b>{nextT ? nextT.title : 'Tournaments'}</b><small>{nextT ? (nextT.status === 'running' ? tr('Live now', 'Abhi chal raha hai') : <Countdown at={nextT.startsAt - (serverNow() - Date.now())} prefix={tr('Starts in ', 'Shuru hoga: ')} />) : tr('Weekly, monthly and yearly cups', 'Hafte, mahine aur saal ke cup')}</small></span>
        </button>
        <button class="ticket blue" onClick={() => { sfx.click(); screen.value = 'private'; }}>
          <Art name="friends" size={64} /><em>{tr('Friends', 'Dost')}</em>
          <span><b>{tr('Play with friends', 'Doston ke saath')}</b><small>{tr('Open a table, share the code', 'Table kholo, code bhejo')}</small></span>
        </button>
      </aside>}

      <div class="journey">
        <button class="j-arrow" aria-label="Previous game" onClick={() => step(-1)}><Icon name="back" size={30} /></button>
        <div class="stops" ref={strip}>
          {STOPS.map((id) => { const p = placeOfGame(id); return (
            <button class={'stop' + (id === game ? ' on' : '')} key={id} onClick={() => (id === game ? (pickGame.value = game) : go(id))} aria-label={`${gameInfo(id).name}, ${p.name}`}>
              <span class="st-pic"><img src={photoOf(id)} alt="" loading="lazy" draggable={false} /></span>
              <b>{gameInfo(id).name}</b>{!ph && <small>{p.name}</small>}
            </button>
          ); })}
        </div>
        <button class="j-arrow" aria-label="Next game" onClick={() => step(1)}><Icon name="next" size={30} /></button>
      </div>

      <nav class="lb-nav" aria-label="Main">
        {([['gullak', tr('Daily', 'Gullak'), () => setDaily(true), m.dailyReady ? 1 : 0], ['bag', 'Shop', () => (screen.value = 'shop'), 0], ['letter', 'Missions', () => (screen.value = 'missions'), missionsReady], ['medal', 'Trophies', () => (screen.value = 'trophies'), 0], ['crown', 'Ranks', () => (screen.value = 'leaders'), 0]] as [string, string, () => void, number][]).map(([ic, label, f, n]) => (
          <button class={'nav-b' + (n ? ' has' : '')} key={label} onClick={() => { sfx.click(); f(); }}><Art name={ic} size={46} /><span>{label}</span>{n > 0 && <i class="badge">{n}</i>}</button>
        ))}
      </nav>

      {pickGame.value && <TableSheet game={pickGame.value} onRefill={() => setRefill(true)} />}
      {queue.value && <QueueModal />}
      {daily && <DailyModal onClose={() => setDaily(false)} />}
      {refill && <RefillModal onClose={() => setRefill(false)} />}
    </div>
  );
}

/** Table choice for one game: the same place at five times of day, practice, and a private table. */
function TableSheet({ game, onRefill }: { game: GameId; onRefill: () => void }) {
  const m = me.value!;
  const info = gameInfo(game);
  const tier = tierOf(m.rp);
  const close = () => (pickGame.value = null);
  const [busy, setBusy] = useState(false);
  const join = async (t: TableTier) => {
    if (!FREE_SEATS && m.coins < t.entry) { if (m.coins < REFILL_BELOW) onRefill(); else sfx.error(); return; }
    setLastGame(game); setBusy(true);
    const r = await act('queue.join', { game, tableId: t.id });
    setBusy(false); if (r !== null) close();
  };
  /** never played or learned this game here: the free ways to start come first, the coin tables after them */
  const fresh = !settings.value.learned.includes(game) && !bookOf(game).played;
  const kinds = VARIANTS[game]; const [kind, setKind] = useState(kinds?.[0].id);
  const practice = () => { setLastGame(game); close(); startPractice(game, variantOpts(game, kind)); };
  const solo = async (draw: 1 | 3) => { setLastGame(game); setBusy(true); const r = await act('solo.start', { draw }); setBusy(false); if (r !== null) close(); };
  const friends = async () => { setLastGame(game); const code = await act<string>('private.create', { game, variant: kind }); if (code) close(); };
  const pay = FREE_SEATS ? (GAMES[game].payout === 'team' ? tr('Free to sit. Partners sit opposite, and both winners get coins for the shop.', 'Baithna free hai. Partner saamne baithta hai, jeetne wale dono ko dukaan ke liye coin.') : tr('Free to sit. First and second place get coins for the shop.', 'Baithna free hai. Pehle aur doosre number ko dukaan ke liye coin.')) : GAMES[game].payout === 'chips' ? tr('Your entry becomes your chips, and you take home what you end with.', 'Entry ke chips milte hain, aakhir mein jitne bache utne tumhare.') : GAMES[game].payout === 'team' ? tr('Partners sit opposite. Both winners take 1.8 times the entry.', 'Partner saamne baithta hai. Jeetne wale dono ko entry ka 1.8 guna.') : tr('First place takes 2.4 times the entry, second gets 1.2 times.', 'Pehle number ko entry ka 2.4 guna, doosre ko 1.2 guna.');
  return (
    <Modal title={game === 'solitaire' ? tr('Choose a deal', 'Kaun sa khelna hai?') : tr(`Choose a ${info.name} table`, `${info.name}: table chuno`)} onClose={close} wide class="table-sheet"><div class={'ts-body' + (fresh ? ' fresh' : '')}>
      {game === 'solitaire' ? (
        <div class="sol-pick">
          {([1, 3] as const).map((d) => (
            <button class="tier" key={d} disabled={busy} onClick={() => void solo(d)} style={{ '--m': `url(${photoOf(game, d === 1 ? 'subah' : 'shaam')})` } as JSX.CSSProperties}>
              <i class="t-sky" /><b>Draw {d}</b><small>{d === 1 ? tr('Easier: one card at a time', 'Aasan: ek ek patta khulta hai') : tr('Classic: three cards at a time', 'Classic: teen teen patte khulte hain')}</small>
              <span class="t-win">{tr('Win', 'Jeet')} <Coins n={d === 1 ? SOLITAIRE_REWARD.draw1 : SOLITAIRE_REWARD.draw3} /></span><span class="t-go">{tr('Play', 'Khelo')}</span>
            </button>
          ))}
        </div>
      ) : (
        <div class="tiers">
          {TABLES.map((t) => {
            const locked = TIERS.indexOf(tier) < tierIndex(t.minRank); const poor = !FREE_SEATS && m.coins < t.entry;
            return (
              <button class={'tier' + (locked ? ' locked' : '') + (poor && !locked ? ' poor' : '')} key={t.id} disabled={busy} style={{ '--m': `url(${photoOf(game, MOOD_OF_LEVEL[t.level])})` } as JSX.CSSProperties} onClick={() => (locked ? sfx.error() : void join(t))}>
                <i class="t-sky" /><b>{t.name}</b><small>{FREE_SEATS && t.level === 2 ? tr('Lamps are lit, players get better', 'Diye jal gaye, khiladi pakke hue') : FREE_SEATS && t.level === 4 ? tr('Fireworks and the best players', 'Aatishbaazi aur sabse pakke khiladi') : w(t.blurb)}</small>
                {!FREE_SEATS && <span class="t-row">Entry <Coins n={t.entry} /></span>}<span class="t-win">{FREE_SEATS ? tr('1st place', 'Pehla number') : tr('Win up to', 'Jeeto')} <Coins n={winUpTo(game, t.entry)} /></span>
                <span class="t-go">{locked ? <><Icon name="lock" size={16} /> {TIERS[tierIndex(t.minRank)].name} rank</> : poor ? tr(`Need ${short(t.entry)} coins`, `${short(t.entry)} coin chahiye`) : tr('Play', 'Khelo')}</span>
              </button>
            );
          })}
        </div>
      )}
      <p class="ts-pay">{game === 'solitaire' ? tr(`Free to play. A win pays coins up to ${SOLITAIRE_REWARD.perDay} times a day.`, `Khelna free hai. Din mein ${SOLITAIRE_REWARD.perDay} baar tak jeet pe coin milte hain.`) : pay}</p>
      {kinds && (
        <div class="ts-kinds" role="radiogroup" aria-label="Kind of game for practice and private tables">
          <span>{ALONE ? tr('For practice', 'Practice ke liye') : tr('For practice and friends', 'Practice aur doston ke liye')}</span>
          <div class="seg">{kinds.map((k) => <button key={k.id} role="radio" aria-checked={kind === k.id} class={kind === k.id ? 'on' : ''} onClick={() => { sfx.click(); setKind(k.id); }}>{k.name}</button>)}</div>
          <small>{w(kinds.find((k) => k.id === kind)?.note ?? '')}</small>
        </div>
      )}
      <div class="ts-more">
        {fresh && <p class="ts-first">{tr('First time? Start here, it costs nothing.', 'Pehli baar? Yahan se shuru karo, coin nahi lagte.')}</p>}
        {lessonOf(game) && <button class={'ts-alt learn' + (settings.value.learned.includes(game) ? '' : ' hot')} onClick={() => { setLastGame(game); close(); startLearning(game, lessonOf(game)!.opts); }}><Icon name="bulb" size={30} /><span><b>{tr('Learn by playing', 'Khel ke seekho')}</b><small>{tr('A slow first game with a teacher', 'Dheema pehla game, sikhane wale ke saath')}</small></span></button>}
        <button class="ts-alt" onClick={() => practice()}><Icon name="cards" size={30} /><span><b>Practice</b><small>{tr('Free, against computer players', 'Free, computer ke saath')}</small></span></button>
        {game !== 'solitaire' && !ALONE && <button class="ts-alt" onClick={() => void friends()}><Icon name="friends" size={30} /><span><b>Private table</b><small>{tr('Get a code for your friends', 'Doston ke liye code')}</small></span></button>}
      </div>
    </div></Modal>
  );
}

function QueueModal() {
  const q = queue.value!;
  const [, t] = useState(0);
  useEffect(() => { const i = setInterval(() => t((x) => x + 1), 250); return () => clearInterval(i); }, []);
  const tier = TABLES.find((x) => x.id === q.tableId);
  const waited = Math.max(0, Math.floor((serverNow() - q.since) / 1000));
  const botsIn = Math.max(0, Math.ceil((q.botsAt - serverNow()) / 1000));
  return (
    <Modal title={`${gameInfo(q.game).name}, ${tier?.name ?? ''} table`}>
      <div class="finding">
        <div class="find-seats">
          {Array.from({ length: q.seats }, (_, i) => (
            <div class={'find-seat' + (i === 0 ? ' me' : i < q.waiting ? ' in' : '')} key={i}>
              {i === 0 ? <Avatar avatar={me.value!.avatar} frame={me.value!.equip.frame} size={62} /> : <span class="find-q">{i < q.waiting && <Icon name="check" size={28} />}</span>}
            </div>
          ))}
        </div>
        <div class="find-time">{waited}<small>s</small></div>
        <p class="center">{botsIn > 0 ? tr(`Finding players. In ${botsIn}s, computer players (marked AI) take the seats that are still open.`, `Khiladi dhoondh rahe hain. ${botsIn}s mein khaali jagah pe computer (AI likha hoga) baith jaayega.`) : tr('Seating the table', 'Table lag rahi hai')}</p>
        <div class="row-btns"><Btn kind="glass" onClick={() => void act('queue.leave')}>{tr('Cancel', 'Rehne do')}</Btn></div>
      </div>
    </Modal>
  );
}

function DailyModal({ onClose }: { onClose: () => void }) {
  const m = me.value!;
  const day = m.dailyReady ? (m.streak > 0 ? Math.min(m.streak, 6) : 0) : Math.max(0, Math.min(m.streak, 7) - 1);
  const [smash, setSmash] = useState(false);
  return (
    <Modal title={tr('Daily gullak', 'Roz ki gullak')} onClose={onClose} class="daily-modal">
      <div class={'gullak' + (smash ? ' smash' : '')}><Art name="gullak" size={150} />{smash && Array.from({ length: 16 }, (_, i) => <i class="gc" key={i} style={{ '--a': `${i * 22.5}deg`, '--d': `${70 + (i % 4) * 26}px` } as JSX.CSSProperties}><CoinIcon size={26} /></i>)}</div>
      <p class="center">{tr('Break the clay pot every day. Day 7 pays the most.', 'Roz ek gullak todo. Saatve din sabse zyada milta hai.')}</p>
      <div class="daily">
        {DAILY_BONUS.map((c, i) => <div class={'d-day' + (i < day ? ' done' : '') + (i === day && m.dailyReady ? ' now' : '')} key={i}><small>{tr('Day', 'Din')} {i + 1}</small><b>{short(c)}</b>{i < day && <Icon name="check" size={18} />}</div>)}
      </div>
      <div class="row-btns">
        {m.dailyReady || smash
          ? <Btn disabled={smash} onClick={async () => { const c = await act<number>('daily.claim'); if (c) { sfx.coin(); setSmash(true); setTimeout(onClose, 1500); } }}>{smash ? tr('Collected', 'Mil gaya') : tr('Break it', 'Todo')}</Btn>
          : <span>{tr(`Collected for today. You are on a ${m.streak} day streak.`, `Aaj ka mil gaya. ${m.streak} din se lagataar.`)}</span>}
      </div>
    </Modal>
  );
}

function RefillModal({ onClose }: { onClose: () => void }) {
  const m = me.value!;
  const low = !!PORTAL || m.coins < REFILL_BELOW;
  return (
    <Modal title={tr('Get coins', 'Coin pao')} onClose={onClose}>
      <div class="refill">
        <div class="refill-row"><Art name="gullak" size={44} /><span>{tr('Daily gullak', 'Roz ki gullak')}</span>{m.dailyReady ? <Btn small onClick={async () => { await act('daily.claim'); sfx.coin(); }}>{tr('Collect', 'Lo')}</Btn> : <small>{tr('Tomorrow', 'Kal')}</small>}</div>
        <div class="refill-row"><Art name="letter" size={44} /><span>{tr('Daily missions', 'Roz ke mission')}</span><Btn small kind="glass" onClick={() => { onClose(); screen.value = 'missions'; }}>{tr('Open', 'Kholo')}</Btn></div>
        {VIDEOS && <div class="refill-row"><Art name="coin" size={44} /><span>{OWN_PAGE ? tr(`Out of coins? ${fmt(REFILL_COINS)} free`, `Coin khatam? ${fmt(REFILL_COINS)} free`) : PORTAL ? tr(`Watch a video: +${fmt(REFILL_COINS)} coins`, `Video dekho: +${fmt(REFILL_COINS)} coin`) : tr(`Watch an ad for ${fmt(REFILL_COINS)}`, `Ad dekho, ${fmt(REFILL_COINS)} pao`)}</span>
          {low && m.adRewardsLeft > 0
            ? <Btn small kind={PORTAL ? 'ghost' : 'green'} class={PORTAL ? 'film' : ''} onClick={async () => { const ok = await platform.rewardedAd(); if (!ok) return; const c = await act<number>('ad.refill'); if (c) { sfx.coin(); if (ALONE) toast(tr(`${fmt(c)} coins added`, `${fmt(c)} coin aa gaye`), 'good'); onClose(); } }}>{PORTAL && <i class="film-ic" aria-hidden="true">🎬</i>}{OWN_PAGE ? tr('Collect', 'Lo') : tr('Watch', 'Dekho')}</Btn>
            : <small>{low ? tr('Used up for today', 'Aaj ke khatam') : tr(`When you have under ${REFILL_BELOW}`, `${REFILL_BELOW} se kam hone pe`)}</small>}
        </div>}
        <p class="small center">{tr("Coins are only for play. They can't be bought, sold or cashed out.", 'Coin sirf khelne ke liye hain. Kharide, beche ya paise mein badle nahi ja sakte.')}</p>
      </div>
    </Modal>
  );
}
