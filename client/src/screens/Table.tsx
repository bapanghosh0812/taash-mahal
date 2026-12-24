import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { latestTable, me, screen, serverNow, settings, saveSettings, tableGone, tableInbox, toast } from '../store';
import { act, call } from '../net';
import { tr } from '../i18n';
import { w } from '../words';
import { sfx } from '../audio';
import { platform } from '../platform';
import { Avatar, Btn, CountUp, Modal, fmt, short } from '../ui/bits';
import { Art, Icon } from '../ui/icons';
import { PlaceBoard } from '../ui/placeboard';
import { BOARDS } from '../boards';
import { geoOf } from '../boards/three';
import { tableLook, view as eye } from '../three/view';
import type { BoardDef } from '../boards/types';
import { advice, nope, type Gain, type Story } from '../boards/say';
import { Caller, CardsPick, GoOn, LangPick, MenuBtn, SpeedPick } from '../ui/caller';
import { Coach, coachStep, lessonOf } from '../learn';
import { ITEM } from '../../../shared/src/cosmetics';
import { TABLES } from '../../../shared/src/economy';
import { gameInfo } from '../../../shared/src/games';
import type { TableView } from '../../../shared/src/protocol';
import { isLocal, localTable, leaveLocal, startPractice, startLearning, startLocal } from '../practice';
import { Pin, box, clearPieces, stage, useApart } from '../three/host';
import { KHAAS } from '../khaas';
import { KhaasSheet, SeatCard, panel } from '../khaas/sheet';
import { buzz, clearQueue, early, keep, on, prefs, queued, record, speak, spot, store, write, faceOf } from '../khaas/core';
import { onShake } from '../khaas/race';
import { ShowMine } from '../khaas/bets';
import { FREE_SEATS, PORTAL, VIDEOS } from '../portal';
import { MOOD_OF_LEVEL, placeInfo, placeOfGame } from '../three/places';

const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/** Where and when this table is played: the game's own place, and a time of day for each stake. */
export function sceneOf(t: { game: TableView['game']; kind: string; tableId: string }): { place: string; mood: string } {
  if (t.kind === 'tourney') return { place: 'agra', mood: 'jashn' };
  const lv = TABLES.find((x) => x.id === t.tableId)?.level; return { place: placeOfGame(t.game).id, mood: lv === undefined ? 'shaam' : MOOD_OF_LEVEL[lv] };
}

export function Table() {
  const [view, setView] = useState<TableView | null>(latestTable);
  const [modal, setModal] = useState<'score' | 'fair' | 'leave' | 'emote' | 'rules' | 'review' | 'more' | 'khaas' | null>(null);
  const [seatCard, setSeatCard] = useState<number | null>(null);
  const [log, setLog] = useState<{ id: number; s: Story }[]>([]);
  const [logOpen, setLogOpen] = useState(false);
  const [told, setTold] = useState<{ s: Story | null; k: number }>({ s: null, k: 0 });
  const [pops, setPops] = useState<(Gain & { key: number })[]>([]);
  const tellT = useRef(0);
  const seenSeq = useRef('');
  const lastTick = useRef(0);
  const [showResult, setShowResult] = useState(false); const [starTip, setStarTip] = useState(false);
  const [bubbles, setBubbles] = useState<Record<number, { text: string; key: number }>>({});
  const [ready, setReady] = useState(false);
  const [load, setLoad] = useState(0);
  const [, tick] = useState(0);
  const busy = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const st = stage.value;
  const b = box.value; const ph = b.phone;

  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 200); return () => clearInterval(i); }, []);
  // the portal hears when play really runs: not while a menu, a result or another page is up
  const running = !!view && ready && view.started && !view.over && modal === null && seatCard === null;
  useEffect(() => { if (running) platform.gameplayStart(); else platform.gameplayStop(); }, [running]);
  useEffect(() => { const f = () => { if (document.hidden) platform.gameplayStop(); else if (runRef.current) platform.gameplayStart(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const runRef = useRef(running); runRef.current = running;
  // Escape opens the menu, which holds a table played on this device, and closes whatever is open
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key !== 'Escape' || !viewRef.current) return; e.preventDefault(); if (seatCard !== null) setSeatCard(null); else setModal((m) => (m ? null : 'more')); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [seatCard]);
  useEffect(() => { return () => { platform.gameplayStop(); clearPieces(); stage.peek()?.setTurn(-1); void stage.peek()?.setSeats([null]); }; }, []);

  // the server closed the table (for example after the result screen timed out)
  useEffect(() => { if (tableGone.value && !latestTable && !viewRef.current?.result) screen.value = 'lobby'; }, [tableGone.value]);

  /* ---------- the place, the table and the players ---------- */
  const equip = me.value?.equip ?? ({ table: 'table.green.teak', back: 'back.jali.royal', face: 'face.classic', frame: 'frame.plain' } as Record<string, string>);
  const sc = view ? sceneOf(view) : null; const seatKey = view ? view.seats.map((s) => (s ? s.avatar : '-')).join(',') + '|' + view.you : '';
  useEffect(() => {
    if (!st || !view || !sc) return; let off = false; const n = view.seats.length;
    void (async () => {
      st.look(b.tall ? (ph ? phoneLook(view.game) : view.game === 'ludo' ? { sy: -.10, dist: .93 } : {}) : tableLook(view.game, n, b.W, b.H, geoOf(view.game, n).hand(handCount(view)).top), true); setLoad(.08);
      await Promise.all([st.setTable(view.game, equip.table).then(() => setLoad((x) => x + .1)), st.setPlace(sc.place, (f) => setLoad(.1 + f * .8)), st.setSeats(Array.from({ length: n }, (_, r) => { const s = view.seats[(view.you + r) % n]; return s && r ? { avatar: s.avatar } : null; }))]).catch((e) => console.warn(e));
      if (off) return; st.setMood(sc.mood, true); st.setDeck(BOARDS[view.game].deck ?? 'std', faceOf(view.game, equip.face), equip.back); setLoad(1); setReady(true);
    })(); return () => { off = true; };
  }, [st, view?.id, view?.game, sc?.place, sc?.mood, equip.table]);
  useEffect(() => { if (!st || !view || !ready || (b.tall && !ph)) return; const n = view.seats.length; st.look(b.tall ? phoneLook(view.game) : tableLook(view.game, n, b.W, b.H, geoOf(view.game, n).hand(handCount(view)).top), true); }, [b.W, b.H, ready]);
  useEffect(() => { if (!st || !view || !ready) return; const n = view.seats.length; void st.setSeats(Array.from({ length: n }, (_, r) => { const s = view.seats[(view.you + r) % n]; return s && r ? { avatar: s.avatar } : null; })); }, [seatKey, ready]);
  const face = view ? faceOf(view.game, equip.face) : 'classic';
  useEffect(() => { if (st && view && ready) st.setDeck(BOARDS[view.game].deck ?? 'std', face, equip.back); }, [face, equip.back, ready]);

  // moves the player asked the table to make: a card chosen early, the only one that fits, a roll
  const mineNow = !!view && view.started && !view.over && view.turn === view.you && !view.rest?.gate;
  useEffect(() => { if (!view || !mineNow || !ready || (modal !== null && modal !== 'emote') || (isLocal() && localTable()?.o.learn)) return; const m = KHAAS[view.game].auto?.(view); if (!m) return; const i = setTimeout(() => void sendMove(m.a), m.ms); return () => clearTimeout(i); }, [view?.seq, view?.id, mineNow, ready, modal, prefs.value]);
  useEffect(() => { if (view?.game !== 'ludo' || !mineNow || !view.g.canRoll || !on('ludo', 'shake')) return; return onShake(() => void sendMove({ t: 'roll' })); }, [view?.seq, mineNow, prefs.value]);
  // out of the hand in practice: the rest is played quickly
  const outNow = !!view && !view.over && view.kind === 'solo' && (view.game === 'teenpatti' ? view.g.players[view.you]?.status === 'packed' : view.game === 'poker' ? !!view.g.seats[view.you]?.folded : false);
  // once, in the first ordinary game: where the extras are
  useEffect(() => { if (ph || !view?.started || (isLocal() && localTable()?.o.learn) || starTip || store('star', 0)) return; const i = setTimeout(() => { setStarTip(true); keep('star', 1); }, 9000); return () => clearTimeout(i); }, [view?.started, view?.id]);
  useEffect(() => { if (!starTip) return; const i = setTimeout(() => setStarTip(false), 9000); return () => clearTimeout(i); }, [starTip]);
  useApart('.plate-pin .pin-in', `${view?.seq}-${view?.turn}`);
  useEffect(() => { if (view && outNow && isLocal() && on(view.game, 'rush')) localTable()?.hurry(); }, [outNow, view?.seq, prefs.value]);
  useEffect(() => () => { clearQueue(); panel.value = null; if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel(); }, []);

  // practice waits while the rules, scores or a menu cover the table, or the page is in the background
  useEffect(() => { const lt = localTable(); if (!lt || !view || view.over) return; const on = (modal !== null && modal !== 'emote') || seatCard !== null; if (on) { lt.hold(true, 'menu'); return () => lt.hold(false, 'menu'); } }, [modal, seatCard, view?.id]);
  useEffect(() => { const f = () => localTable()?.hold(document.hidden, 'away'); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);

  const say = (seat: number, text: string, ms = 2600) => {
    const key = Math.random();
    setBubbles((x) => ({ ...x, [seat]: { text, key } }));
    setTimeout(() => setBubbles((x) => (x[seat]?.key === key ? (({ [seat]: _, ...rest }) => rest)(x) : x)), ms);
  };

  /** Puts a story on the board over the table, pops what was gained on the plates and keeps it in the log. */
  const tell = (t: TableView, x: Story, more = false) => {
    speak(x, !more); setTold({ s: x, k: t.seq + Math.random() }); setLog((l) => [{ id: t.seq + Math.random(), s: x }, ...l].slice(0, 80));
    if (x.gains?.length) { const key = Math.random(); setPops((p) => [...p, ...x.gains!.map((g) => ({ ...g, key: key + g.seat }))]); setTimeout(() => setPops((p) => p.filter((q) => Math.abs(q.key - key) > 12)), 2600); }
  };

  /* ---------- play queued views one by one, with movement ---------- */
  useEffect(() => {
    if (busy.current || !tableInbox.value.length || (!ready && st)) return;
    busy.current = true;
    void (async () => {
      while (tableInbox.value.length) {
        const [next, ...rest] = tableInbox.value;
        tableInbox.value = rest;
        const fast = rest.length > 4 || document.hidden;
        try { await show(next, fast); } catch (e) { console.warn(e); setView(next); }
      }
      busy.current = false;
    })();
  }, [tableInbox.value, ready, st]);

  async function show(t: TableView, fast: boolean): Promise<void> {
    const prev = viewRef.current; const board = BOARDS[t.game]; const s = stage.peek(); const n = t.seats.length; const rel = (x: number) => (x - t.you + n) % n;
    if (t.ev.k === 'emote' && typeof t.ev.seat === 'number') {
      const it = ITEM['emote.' + t.ev.emote];
      if (it) { say(t.ev.seat, String(it.p.text)); const d = s?.dolls[rel(t.ev.seat)]; if (d) (['gg', 'nice', 'king', 'fire', 'boom', 'rocket', 'trophy', 'lol'].includes(String(t.ev.emote)) ? d.cheer(1) : d.reach(null, .9, 'tap')); }
      setView(t); return;
    }
    if (prev?.id !== t.id) { clearQueue(); setSeatCard(null); setLog([]); setTold({ s: null, k: 0 }); setPops([]); s?.pieces.clear(); setShowResult(false); nope.value = null; }
    if (t.ev.k !== 'sync' && t.ev.k !== 'seat') { nope.value = null; advice.value = null; }
    const same = prev && prev.id === t.id && !fast; const news = t.ev.k !== 'sync' && t.ev.k !== 'seat' && t.ev.k !== 'end' && seenSeq.current !== `${t.id}-${t.seq}`; seenSeq.current = `${t.id}-${t.seq}`;
    if (news) {
      record(t); if (t.ev.k === 'deal' || t.ev.k === 'redeal' || t.ev.k === 'back' || t.ev.k === 'again' || t.rest?.gate) clearQueue();
      const st = t.ev.k === 'back' ? { seat: t.you, text: tr('Your last move is taken back', 'Tumhari pichhli chaal wapas aa gayi'), why: tr('Choose again', 'Ab phir se chuno') } : t.ev.k === 'again' ? { text: tr('The same start once more', 'Wahi shuruaat, ek baar aur'), why: t.game === 'ludo' ? undefined : tr('Exactly the cards you had before', 'Bilkul wahi patte jo pehle mile the') } : t.ev.k === 'shown' && typeof t.ev.seat === 'number' ? { seat: t.ev.seat, text: tr(`${t.ev.seat === t.you ? 'You' : t.seats[t.ev.seat]?.name} turned up the cards`, `${t.ev.seat === t.you ? 'Tumne' : `${t.seats[t.ev.seat]?.name} ne`} apne patte dikhaye`) } : board.story(t, prev?.id === t.id ? prev : null); clearTimeout(tellT.current);
      if (st) { tell(t, st); if (st.then) { const beat = Math.min(900, t.rest?.ms ? t.rest.ms * .3 : 900); const next = st.then; if (fast) tell(t, next, true); else tellT.current = window.setTimeout(() => tell(t, next, true), beat); } }
    }
    if (s) { if (t.started && (news || !same)) board.react?.(t, same ? prev : null, s, rel); s.setTurn(t.started && !t.over && t.turn >= 0 ? rel(t.turn) : -1); }
    setView(t); if (news || t.ev.k === 'end') spot(t, prev?.id === t.id ? prev : null, KHAAS[t.game]);
    if (t.ev.k === 'again') setShowResult(false); if (t.ev.k === 'end') { if (!localTable()?.redo) write(t, KHAAS[t.game]); onEnd(t); }
    if (!same) { if (fast) await frames(); coachStep(t, prev); return; }
    if (news) board.sound?.(t);
    if (t.turn === t.you && prev!.turn !== t.you && !t.over) { sfx.turn(); buzz(); }
    await frames();
    await s?.settled();
    coachStep(t, prev);
  }

  function onEnd(t: TableView) {
    const r = t.result; if (!r) return; const s = stage.peek();
    const won = r.winners ? r.winners.includes(t.you) : t.game === 'solitaire' ? !!r.won : r.order[0] === t.you;
    const n = t.seats.length; t.seats.forEach((_, i) => { const d = s?.dolls[(i - t.you + n) % n]; const w = r.winners ? r.winners.includes(i) : r.order[0] === i; d?.cheer(w ? 1 : -1); });
    setTimeout(() => { setShowResult(true); if (won) { sfx.win(); s?.fx.shower(s.world({ on: 'table', x: 0, z: 0 })); platform.happy(); } else sfx.lose(); }, 900);
  }

  if (!view || !ready) return <Arriving view={view} f={load} />;

  const board = BOARDS[view.game];
  const info = gameInfo(view.game);
  const local = view.kind === 'solo' ? localTable() : null; const learning = !!local?.o.learn;
  const n = view.seats.length;
  const relOf = (seat: number) => (seat - view.you + n) % n;
  const geo = geoOf(view.game, n);
  const myTurn = view.started && !view.over && view.turn === view.you;
  const props = { t: view, act: (a: unknown) => void sendMove(a), myTurn, geo, rel: relOf, back: equip.back, face: equip.face };
  const people = view.seats.filter((s) => s && !s.bot).length;
  const hint = myTurn ? board.hint?.(view) ?? null : null;
  const waitingPrivate = view.kind === 'private' && !view.started;
  const leave = async () => {
    setModal(null);
    await act('table.leave');
    screen.value = 'lobby';
    if (!isLocal() && !PORTAL && view.kind !== 'solo') void platform.midgameAd();
  };
  async function sendMove(a: unknown) { advice.value = null; queued.value = null; early.value = null; try { await call('table.act', { a }); } catch (e) { sfx.error(); toast((e as Error).message, 'bad', 2600); } }

  /** Share of the turn left for a seat, from the server's deadline (the same for every viewer). */
  const timerOf = (seat: number): number | null => {
    if (view.turn !== seat || !view.turnEndsAt || view.over) return null;
    return Math.max(0, Math.min(1, (view.turnEndsAt - serverNow()) / (view.turnMs || 15000)));
  };
  const secsOf = (_seat: number) => Math.max(0, Math.ceil((view.turnEndsAt - serverNow()) / 1000));
  if (myTurn && view.turnEndsAt) { const left = secsOf(view.you); if (left <= 5 && left > 0 && lastTick.current !== left) { lastTick.current = left; sfx.tick(); } }

  const my = view.seats[view.you]; const myNote = view.started && !board.solo ? board.seatNote?.(view, view.you, ph) : null; const allAi = people <= 1;
  const sub = view.tourney ? view.tourney.stage : view.kind === 'public' ? `${TABLES.find((x) => x.id === view.tableId)?.name ?? ''}${FREE_SEATS ? '' : `, ${tr('entry', 'entry')} ${short(view.entry)}`}` : view.kind === 'private' ? `${tr('Private table', 'Private table')} ${view.code}` : learning ? tr('Learning', 'Seekh rahe ho') : view.game === 'solitaire' ? view.title.split(' · ')[1] ?? '' : tr('Practice', 'Practice');
  const tools: { k: string; ic: string; label: string; on?: boolean; go: () => void }[] = [];
  const extras = () => { setStarTip(false); panel.value = null; setModal('khaas'); };
  // the simple table of a phone keeps one button on top: everything else is in the menu behind it
  if (ph && view.started && !learning) tools.push({ k: 'khaas', ic: 'star', label: tr('Extras in this game', 'Is game ki khaas cheezein'), go: extras });
  if (!board.solo && view.started) tools.push({ k: 'say', ic: 'chat', label: tr('Say something', 'Kuch bolo'), go: () => setModal('emote') });
  if (board.review && view.started && (board.review.allowed?.(view) ?? true)) tools.push({ k: 'review', ic: 'cards', label: board.review.label(), go: () => setModal('review') });
  if (board.Score && view.started) tools.push({ k: 'score', ic: 'scroll', label: tr('Scores', 'Hisaab'), go: () => setModal('score') });
  if (!board.solo && view.started) tools.push({ k: 'log', ic: 'log', label: tr('All moves so far', 'Ab tak ki saari chaal'), on: logOpen, go: () => { setLogOpen(!logOpen); setModal(null); } });
  tools.push({ k: 'rules', ic: 'book', label: tr('How to play', 'Kaise khelte hain'), go: () => setModal('rules') });
  if (view.kind === 'solo' && !learning && lessonOf(view.game)) tools.push({ k: 'learn', ic: 'bulb', label: tr('Learn by playing', 'Khel ke seekho'), go: () => startLearning(view.game, lessonOf(view.game)!.opts) });
  if (view.fair.commit) tools.push({ k: 'fair', ic: 'shield', label: tr('Fair play proof', 'Imaandari ka saboot'), go: () => setModal('fair') });
  const snd: (typeof tools)[number] = { k: 'snd', ic: settings.value.sound ? 'sound' : 'mute', label: settings.value.sound ? tr('Mute', 'Awaaz band') : tr('Sound on', 'Awaaz chalu'), go: () => saveSettings({ sound: !settings.value.sound }) };
  const wide = b.W >= 900; const shown = ph ? [] : tools.filter((x) => x.k === 'review' || x.k === 'score').slice(0, b.W < 520 && !b.low ? 1 : 2);
  /** the last button always carries its name; the ones before it only where the board over the table leaves room */
  const named = (i: number) => wide && b.W >= (i === shown.length - 1 ? 1180 : 1500);
  const canAdvise = !!board.advise && view.kind === 'solo' && isLocal(); const askAdvice = () => { const lt = localTable(); const a = lt?.suggest(); if (!a) return; const w = board.advise!(view, a); if (w) advice.value = { ...w, act: a }; };
  const gate = !!view.rest?.gate && !view.over; const no = nope.value, adv = myTurn ? advice.value : null;
  // a phone held sideways: my name stands left of the cards, the buttons of some games right of them
  eye.handL = view.game === 'rummy' ? 10 : 96; eye.handR = view.game === 'rangoli' ? 256 : view.game === 'rummy' ? 148 : 70;
  const handTop = board.solo ? b.H : view.game === 'ludo' ? b.H - (b.tall ? 96 : 4) : geo.hand(handCount(view)).top;

  return (
    <div class={`play game-${view.game} n${n} ${b.tall ? 'tall' : 'wide'} ${b.low ? 'low' : ''} ${!b.tall && !b.low && b.H < 700 ? 'short' : ''} ${board.solo ? 'solo' : ''} ${myTurn ? 'mine' : ''} ${view.game !== 'rangoli' && view.game !== 'ludo' && on(view.game, 'four') ? 'four' : ''}`} style={{ '--ht': `${Math.round(b.H - handTop)}px` } as JSX.CSSProperties}>
      {view.started && <board.Scene {...props} />}

      {!board.solo && view.seats.map((s, i) => {
        const r = relOf(i); if (r === 0) return null;
        if (!s) return <Pin head={r} at={{ on: 'table', ...geo.spot(r, 1.35), y: .55 }} class="plate-pin" key={`p${i}`}><div class="plate empty">{tr('Open seat', 'Khaali jagah')}</div></Pin>;
        const tm = timerOf(i);
        return (
          <Pin head={r} class="plate-pin" {...plateSpot(view.game, r, n, b)} key={`p${i}`}>
            <div class={`plate ${view.turn === i ? 'turn' : ''} ${s.away || !s.connected ? 'away' : ''} ${ph && board.isOut?.(view, i) ? 'out' : ''}`} style={{ '--f1': ITEM[s.frame]?.p.c1, '--f2': ITEM[s.frame]?.p.c2 } as JSX.CSSProperties}>
              {tm !== null && !ph && <Ring f={tm} secs={secsOf(i)} />}
              <div class="pl-tx"><b>{s.name}{s.bot && !(ph && allAi) && <i class="ai">AI</i>}</b><span class="note">{(view.started ? board.seatNote?.(view, i, ph) : null) ?? (ph ? null : <>{tr('Level', 'Level')} {s.level}{s.away ? tr(', away', ', bahar') : ''}</>)}</span></div>
              {ph && tm !== null && <Bar f={tm} secs={secsOf(i)} />}
            </div>
            <button class="plate-hit" aria-label={tr(`About ${s.name}`, `${s.name} ke baare mein`)} onClick={() => { sfx.click(); setSeatCard(i); }} />
            {pops.filter((p) => p.seat === i).map((p) => <div class={'gain' + (p.good === false ? ' bad' : '')} key={p.key}>{p.text}</div>)}
            {bubbles[i] && <div class="bubble" key={bubbles[i].key}>{bubbles[i].text}</div>}
          </Pin>
        );
      })}

      <header class="hud">
        <button class="hbtn" aria-label={tr('Leave table', 'Table chhodo')} onClick={() => (view.over ? void leave() : setModal('leave'))}><Icon name="back" /></button>
        {(!ph || waitingPrivate) && <div class="hud-title"><b>{info.name}</b><span>{sub}</span></div>}
        <div class="hud-tools">
          {shown.map((x, i) => <button class={'hbtn' + (x.on ? ' on' : '') + (named(i) ? ' text' : '')} key={x.k} aria-label={x.label} title={x.label} aria-pressed={x.on} onClick={() => { sfx.click(); x.go(); }}><Icon name={x.ic} />{named(i) && <span>{x.label}</span>}</button>)}
          {!ph && view.started && !learning && <button class={'hbtn khaas-b' + (wide && b.W >= 1180 ? ' text' : '')} aria-label={tr('Extras', 'Khaas')} title={tr('Extras in this game', 'Is game ki khaas cheezein')} onClick={() => { sfx.click(); extras(); }}><Icon name="star" />{wide && b.W >= 1180 && <span>{tr('Extras', 'Khaas')}</span>}</button>}
          <button class="hbtn" aria-label={tr('Menu', 'Menu')} onClick={() => { sfx.click(); setModal('more'); }}><Icon name="menu" /></button>
        </div>
        {starTip && modal === null && <button class="star-tip" onClick={() => { sfx.click(); extras(); }}><Icon name="star" size={18} /><span>{tr('Extras of this game are here', 'Is game ke khaas features yahan hain')}</span></button>}
      </header>

      {!board.solo && view.started && <Caller view={view} story={told.s} k={told.k} left={view.turn >= 0 ? timerOf(view.turn) : null} secs={secsOf(view.turn)} />}

      {my && !board.solo && (
        <div class={'me-plate' + (myTurn ? ' turn' : '')}>
          {!ph && <div class="me-av"><Avatar avatar={my.avatar} frame={my.frame} size={b.tall || b.low ? 46 : 68} timer={timerOf(view.you)} />{timerOf(view.you) !== null && <span class={'secs' + (secsOf(view.you) <= 5 ? ' low' : '')}>{secsOf(view.you)}</span>}</div>}
          <div class="pl-tx"><b>{tr('You', 'Tum')}</b><span class="note">{myNote ?? (ph ? null : `Level ${my.level}`)}</span>{ph && timerOf(view.you) !== null && <Bar f={timerOf(view.you)!} secs={secsOf(view.you)} />}</div>
          {pops.filter((p) => p.seat === view.you).map((p) => <div class={'gain mine' + (p.good === false ? ' bad' : '')} key={p.key}>{p.text}</div>)}
          {bubbles[view.you] && <div class="bubble mine" key={bubbles[view.you].key}>{bubbles[view.you].text}</div>}
        </div>
      )}

      {waitingPrivate ? <WaitingPanel view={view} /> : !gate && (
        <div class="dock">
          {no ? <div class="turn-hint no" key={no.key} role="alert">{no.text}</div>
            : adv ? <button class="turn-hint tip" key="adv" onClick={() => void sendMove(adv.act)}><Icon name="bulb" size={20} /><span>{adv.text}</span><em>{tr('Do it', 'Yahi karo')}</em></button>
              : hint ? <div class={'turn-hint' + (canAdvise ? ' ask' : '')} key={`h${view.seq}`}>{!board.solo && <i>{tr('Your turn', 'Tumhari baari')}</i>}<span>{hint}</span>{canAdvise && <button class="help-b" onClick={() => { sfx.click(); askAdvice(); }}><Icon name="bulb" size={18} />{tr('Help', 'Madad')}</button>}</div> : null}
          {view.canRedeal && <button class="redeal" onClick={() => { sfx.shuffle(); void sendMove({ t: 'redeal' }); }}><Icon name="shuffle" size={18} /> {tr('New cards', 'Naye patte')}</button>}
          {view.started && <board.Dock {...props} />}
        </div>
      )}

      {gate && <GoOn view={view} label={view.turn >= 0 ? tr('Next move', 'Agli chaal') : board.nextLabel?.(view) ?? tr('Next round', 'Agla round')}>{view.g?.canReveal ? <ShowMine /> : null}</GoOn>}

      {!board.solo && view.started && logOpen && (
        <aside class="table-log" aria-label={tr('All moves so far', 'Ab tak ki saari chaal')}>
          <div class="tl-head"><b>{tr('All moves', 'Saari chaal')}</b><button class="x" aria-label={tr('Close', 'Band karo')} onClick={() => setLogOpen(false)}><Icon name="close" size={16} /></button></div>
          <ol>{log.length ? log.map((l, i) => <li key={l.id} class={(i === 0 ? 'new ' : '') + (l.s.tone ?? '')}>{l.s.text}{l.s.why && l.s.tone === 'win' && <small>{l.s.why}</small>}</li>) : <li class="muted">{tr('Moves show here as they happen.', 'Har chaal yahan likhi jaayegi.')}</li>}</ol>
        </aside>
      )}

      {!ph && !board.solo && view.started && !view.over && !(b.tall && myTurn) && <div class="fabs">
        <button class="hbtn emote-fab" aria-label={tr('Say something', 'Kuch bolo')} onClick={() => setModal('emote')}><Icon name="chat" /></button>
      </div>}

      {learning && <Coach view={view} advise={canAdvise ? askAdvice : undefined} />}

      {view.over && view.result && showResult && <ResultPanel view={view} board={board} onClose={() => setShowResult(false)} />}
      {view.over && view.result && !showResult && <button class="res-back" onClick={() => setShowResult(true)}>{tr('Show result', 'Result dikhao')}</button>}

      {modal === 'more' && (
        <Modal title={info.name} onClose={() => setModal(null)}>
          {ph && <div class="more-list tiles">{[...tools, snd].map((x) => <MenuBtn key={x.k} ic={x.ic} on={x.on} onClick={() => { setModal(null); x.go(); }}>{x.label}</MenuBtn>)}</div>}
          {!board.solo && people <= 1 && <div class="menu-sec"><h4>{tr('Speed of play', 'Khel ki raftaar')}</h4><SpeedPick /></div>}
          {view.game !== 'ludo' && <div class="menu-sec"><h4>{tr('Cards', 'Patte')}</h4><CardsPick /></div>}
          <div class="menu-sec"><h4>{tr('Language', 'Bhasha')}</h4><LangPick /></div>
          {!ph && <div class="more-list">{[...tools, snd].map((x) => <MenuBtn key={x.k} ic={x.ic} on={x.on} onClick={() => { setModal(null); x.go(); }}>{x.label}</MenuBtn>)}</div>}
        </Modal>
      )}
      {modal === 'khaas' && <KhaasSheet t={view} onClose={() => setModal(null)} />}
      {seatCard !== null && <SeatCard t={view} seat={seatCard} onClose={() => setSeatCard(null)} />}
      {modal === 'review' && board.review && <Modal title={board.review.label()} onClose={() => setModal(null)} wide><board.review.Panel t={view} /></Modal>}
      {modal === 'score' && board.Score && <Modal title={tr('Scores', 'Hisaab')} onClose={() => setModal(null)} wide><board.Score t={view} /></Modal>}
      {modal === 'rules' && <Modal title={board.rules().title} onClose={() => setModal(null)} wide><RulesBody board={board} /></Modal>}
      {modal === 'fair' && <FairModal view={view} onClose={() => setModal(null)} />}
      {modal === 'emote' && <EmoteModal onClose={() => setModal(null)} />}
      {modal === 'leave' && (
        <Modal title={tr('Leave the table?', 'Table chhodni hai?')} onClose={() => setModal(null)}>
          <p>{view.kind === 'public' && isLocal() ? (FREE_SEATS ? tr('This game ends here and wins no coins.', 'Yeh game yahin khatam ho jaayega aur coin nahi milenge.') : tr('This game ends here. The coins you paid to sit down are not returned.', 'Yeh game yahin khatam ho jaayega. Baithne ke coin wapas nahi milenge.')) : view.kind === 'public' ? tr('The computer plays your seat until the game ends. Your entry is not returned, and you still get what your seat wins.', 'Game khatam hone tak computer tumhari jagah khelega. Entry wapas nahi milegi, par tumhari seat jo jeetegi woh tumhe milega.') : view.game === 'solitaire' ? tr('Leaving ends this game.', 'Jaane se yeh game khatam ho jaayega.') : tr('The computer takes your seat.', 'Tumhari jagah computer baith jaayega.')}</p>
          <div class="row-btns"><Btn kind="glass" onClick={() => setModal(null)}>{tr('Stay', 'Ruko')}</Btn><Btn kind="red" onClick={() => void leave()}>{tr('Leave', 'Jao')}</Btn></div>
        </Modal>
      )}
    </div>
  );
}


/** Where the camera looks on an upright phone: people a little higher, so the table and the buttons have more room. */
function phoneLook(g: string): { sy: number; dist: number } { return g === 'ludo' ? { sy: -.06, dist: .93 } : g === 'solitaire' ? { sy: .02, dist: .85 } : { sy: .10, dist: .97 }; }

/** A name plate hangs over its player's head, except under the board at the top, where it goes beside the face. */
function plateSpot(g: string, r: number, n: number, b: { tall: boolean; low: boolean; phone: boolean; H: number }): { lift?: number; minY: number; ax?: number; ay?: number; dx?: number } {
  if (b.phone && b.tall) return { lift: .05, minY: g === 'twentynine' ? 150 : 100 }; if (b.phone) return { lift: .04, minY: 84 }; if (b.tall) return { lift: .06, minY: g === 'rummy' ? 220 : g === 'twentynine' ? 268 : 176 }; const side = b.low && n > 2 ? ((r === 1 && g !== 'twentynine') || (n === 5 && r === 2) ? -1 : 1) : n === 4 && r === 2 ? 1 : n === 5 && r === 2 ? -1 : n === 5 && r === 3 ? 1 : 0;
  return side ? { ax: side > 0 ? 0 : 1, ay: .1, dx: side * b.H * .085, minY: b.low ? 58 : 84 } : { lift: .06, minY: b.low ? 60 : 112 };
}

/** cards in your hand, for the space the hand needs */
function handCount(t: TableView): number { const v = t.g; return Math.max(2, (v?.hand ?? v?.cards ?? v?.hole ?? []).length || 2); }

export function RulesBody({ board }: { board: BoardDef }) {
  return <div class="rules-body">{board.rules().lines.map((l, i) => { const m = /^([^:.]{3,34}): (.*)$/s.exec(l); return <p key={i}>{m ? <><b>{m[1]}</b> {m[2]}</> : l}</p>; })}</div>;
}

/** The same countdown on a phone: a line that runs out under the name, and the number only for the last ten seconds. */
function Bar({ f, secs }: { f: number; secs: number }) { return <><i class={'tbar' + (secs <= 5 ? ' low' : '')}><i style={{ transform: `scaleX(${f})` }} /></i>{secs <= 10 && <em class={'tsec' + (secs <= 5 ? ' low' : '')}>{secs}</em>}</>; }
/** A turn's countdown: the ring empties and the number says how many seconds are left. */
export function Ring({ f, secs }: { f: number; secs: number }) {
  return <span class={'ring' + (secs <= 5 ? ' low' : '')} aria-label={`${secs} seconds left`}><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" class="bg" /><circle cx="20" cy="20" r="17" class="fg" pathLength="100" style={{ strokeDashoffset: 100 - f * 100 }} /></svg><b>{secs}</b></span>;
}

/** The way to the table: the station board of the place while its scene loads. */
function Arriving({ view, f }: { view: TableView | null; f: number }) {
  const p = view ? placeInfo(sceneOf(view).place) : null;
  return (
    <div class="arriving">
      {p && <PlaceBoard id={p.id} />}
      {p && <p>{w(p.blurb)}</p>}
      <div class="arr-bar"><i style={{ width: `${Math.max(4, Math.min(100, f * 100))}%` }} /></div>
      {!view && <p>{tr('Taking your seat', 'Tumhari jagah lag rahi hai')}</p>}
    </div>
  );
}

function WaitingPanel({ view }: { view: TableView }) {
  const isHost = view.host === view.you;
  const [copied, setCopied] = useState(false);
  const link = platform.inviteLink(view.code ?? '');
  const seated = view.seats.filter(Boolean).length;
  return (
    <div class="waiting-panel board">
      <div class="wp-title">{tr('Your private table', 'Tumhari private table')}</div>
      <div class="wp-code" aria-label="Table code">{view.code}</div>
      <p>{tr('Friends join with this code. When you start, the computer fills the open seats. No coins or rank change at private tables.', 'Dost is code se aayenge. Shuru karoge toh khaali jagah computer baithega. Private table pe coin ya rank nahi badalta.')}</p>
      <div class="row-btns">
        <Btn kind="glass" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { toast(tr('Copy did not work, share the code instead', 'Copy nahi hua, code hi bhej do'), 'bad'); } }}>{copied ? tr('Link copied', 'Link copy ho gaya') : tr('Copy invite link', 'Invite link copy karo')}</Btn>
        {isHost ? <Btn onClick={() => void act('private.start')}>{tr('Start game', 'Game shuru karo')}</Btn> : <span class="muted">{tr('Waiting for the host to start', 'Host ke shuru karne ka intezaar')}</span>}
      </div>
      <div class="muted small">{tr(`${seated} of ${view.seats.length} seats taken`, `${view.seats.length} mein se ${seated} jagah bhari`)}</div>
    </div>
  );
}

function ResultPanel({ view, board, onClose }: { view: TableView; board: BoardDef; onClose: () => void }) {
  const res = view.result!;
  const you = view.you;
  const coins = res.coins[you] ?? 0;
  const [doubled, setDoubled] = useState(false);
  const tier = TABLES.find((t) => t.id === view.tableId);
  const team = !!res.winners;
  const solo = view.game === 'solitaire';
  const won = team ? res.winners!.includes(you) : solo ? !!res.won : res.order[0] === you;
  const place = res.order.indexOf(you);
  const local = isLocal();
  const extra = board.resultLine?.(view);
  const profit = coins - (view.kind === 'public' ? view.entry : 0);
  const title = solo ? (won ? tr('Solved!', 'Poora ho gaya!') : tr('Game over', 'Game khatam')) : team ? (won ? tr('Your team won!', 'Tumhari team jeeti!') : tr('Your team lost', 'Tumhari team haari')) : won ? tr('You won!', 'Tum jeete!') : tr(['', 'Second place', 'Third place', 'Fourth place', 'Fifth place'], ['', 'Doosra number', 'Teesra number', 'Chautha number', 'Paanchva number'])[place];
  const champ = !team && !solo && !won ? view.seats[res.order[0]] : null;

  const again = async () => {
    const lt = localTable();
    if (lt) {
      if (lt.o.kind === 'solo' && lt.o.entry === 0 && !lt.o.onEnd) { startPractice(view.game, lt.o.opts); return; }
      if (lt.o.kind === 'public') { const { game, tableId } = lt.o; if (await act('queue.join', { game, tableId }) === null) leaveLocal(), (screen.value = 'lobby'); return; }
      startLocal({ ...lt.o, rng: undefined, deal: undefined, daily: undefined, company: undefined });
      return;
    }
    await act('table.leave');
    if (solo) { const draw = view.g?.drawCount === 3 ? 3 : 1; await act('solo.start', { draw }); return; }
    screen.value = 'lobby';
    await platform.midgameAd();
    if (tier && view.kind === 'public') await act('queue.join', { game: view.game, tableId: tier.id });
  };
  const toLobby = async () => {
    if (local) leaveLocal(); else await act('table.leave');
    screen.value = 'lobby';
    if (!local) void platform.midgameAd();
  };

  return (
    <div class={'result-bg ' + (won ? 'won' : 'lost')}>
      <div class="result board">
        <div class="res-ribbon"><span>{title}</span></div>
        {won && <Art name="trophy" size={132} class="res-cup" />}
        {champ && <div class="res-champ">{tr(<><b>{champ.name}</b> won this game</>, <>Yeh game <b>{champ.name}</b> ka raha</>)}</div>}
        {extra && <div class="res-line">{extra}</div>}
        {!solo && (
          <div class={'podium' + (team ? ' team' : '')}>
            {(team ? [...res.winners!, ...res.order.filter((s) => !res.winners!.includes(s))] : res.order).slice(0, 5).map((seat, i) => {
              const s = view.seats[seat];
              if (!s) return null;
              const first = team ? res.winners!.includes(seat) : i === 0;
              return (
                <div class={`pod ${first ? 'p0' : 'pn'} p${i} ${seat === you ? 'me' : ''}`} style={{ '--i': i } as JSX.CSSProperties}>
                  <Avatar avatar={s.avatar} frame={s.frame} size={first ? 74 : 56} />
                  <div class="pod-name">{seat === you ? tr('You', 'Tum') : s.name}</div>
                  {res.stacks && <div class="pod-pts">{short(Math.round(res.stacks[seat]))}</div>}
                  <div class="pod-block">{team ? (first ? tr('Won', 'Jeete') : tr('Lost', 'Haare')) : i + 1}</div>
                </div>
              );
            })}
          </div>
        )}
        {(view.kind === 'public' || (solo && (!local || coins > 0))) && (
          <div class="res-gains">
            <div><span>{profit >= 0 ? tr('Coins won', 'Coin jeete') : tr('Coins back', 'Coin wapas')}</span><b class="gold"><CountUp to={coins * (doubled ? 2 : 1) - (doubled ? view.entry : 0)} /></b></div>
            {!solo && <div><span>Rank</span><b class={res.rp[you] > 0 ? 'plus' : res.rp[you] < 0 ? 'minus' : ''}>{res.rp[you] > 0 ? '+' : ''}{res.rp[you]} RP</b></div>}
            <div><span>XP</span><b>+{res.xp[you]}</b></div>
          </div>
        )}
        {view.kind === 'tourney' && <p class="center">{tr('This table is done. The next stage starts when every table finishes.', 'Yeh table khatam. Sab table khatam hote hi agla stage shuru hoga.')}</p>}
        {local && view.kind === 'solo' && view.entry === 0 && !solo && <p class="muted center">{tr('Practice game: no coins or rank change.', 'Practice game: coin ya rank nahi badla.')}</p>}
        <div class={'row-btns' + (PORTAL ? ' main-first' : '')}>
          {VIDEOS && view.kind === 'public' && res.canDouble && profit > 0 && !doubled && (me.value?.adRewardsLeft ?? 0) > 0 && (
            <Btn kind={PORTAL ? 'ghost' : 'green'} class={PORTAL ? 'film' : ''} onClick={async () => {
              const ok = await platform.rewardedAd();
              if (!ok && PORTAL) return;
              if (!ok) { toast(tr('The ad did not finish, so nothing was added', 'Ad poora nahi chala, isliye kuch nahi juda'), 'bad'); return; }
              const r = await act<number>('table.double', { tableId: view.id });
              if (r) { setDoubled(true); sfx.coin(); }
            }}>{PORTAL ? <i class="film-ic" aria-hidden="true">🎬</i> : <Icon name="play" size={18} />} {PORTAL ? tr(`Watch a video: +${fmt(profit)} coins`, `Video dekho: +${fmt(profit)} coin`) : tr(`Watch ad for ${fmt(profit)} more`, `Ad dekho, ${fmt(profit)} aur pao`)}</Btn>
          )}
          {(view.kind === 'public' || solo || local) && <Btn onClick={() => void again()}>{tr('Play again', 'Phir khelo')}</Btn>}
          <Btn kind="glass" onClick={() => void toLobby()}>{tr('Lobby', 'Lobby')}</Btn>
        </div>
        <div class="res-links">{local && localTable()?.canAgain && <button class="res-peek" onClick={() => { sfx.click(); onClose(); localTable()?.again(); }}>{view.game === 'ludo' ? tr('This race again', 'Yahi daud phir se') : tr('The same cards again', 'Wahi patte phir se')}</button>}{local && !solo && view.kind === 'solo' && view.entry === 0 && <button class="res-peek" onClick={() => { sfx.click(); startPractice(view.game, localTable()!.o.opts, { company: localTable()!.seats }); }}>{tr('Same people again', 'Inhi logon ke saath phir')}</button>}<button class="res-peek" onClick={onClose}>{tr('See the table', 'Table dekho')}</button></div>
      </div>
    </div>
  );
}

function FairModal({ view, onClose }: { view: TableView; onClose: () => void }) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const key = view.fair.key;
    if (!key) return;
    void (async () => {
      try {
        const bytes = new Uint8Array(key.match(/../g)!.map((h) => parseInt(h, 16)));
        const buf = await crypto.subtle.digest('SHA-256', bytes);
        const hex = [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
        setOk(hex === view.fair.commit);
      } catch { setOk(false); }
    })();
  }, [view.fair.key]);
  return (
    <Modal title={tr('Fair play proof', 'Imaandari ka saboot')} onClose={onClose}>
      <p>{tr('Every shuffle and dice roll at this table comes from one secret key made when the game started. You got its lock code at the start. When the game ends the key is shown, and your device checks that it matches the lock code, so nobody could change the cards or dice during the game.', 'Is table ke saare patte aur paase ek chhupi chaabi se nikalte hain, jo game shuru hote hi ban gayi thi. Uska lock code tumhe pehle hi mil gaya. Game khatam hone pe chaabi dikhti hai aur tumhara device khud milata hai, isliye beech mein koi patte ya paase badal nahi sakta.')}</p>
      <div class="fair-list">
        <div class="fair-row"><b>Lock code</b><code>{view.fair.commit.slice(0, 28)}…</code></div>
        <div class="fair-row"><b>{tr('Key', 'Chaabi')}</b>{view.fair.key ? <code>{view.fair.key.slice(0, 28)}…</code> : <span>{tr('shown when the game ends', 'game ke baad dikhegi')}</span>}</div>
        {view.fair.key && <div class="fair-row"><b>{tr('Check', 'Jaanch')}</b>{ok === null ? <span>{tr('checking', 'ho rahi hai')}</span> : ok ? <span class="plus">{tr('Matches', 'Sahi hai')}</span> : <span class="minus">{tr('Does not match', 'Match nahi hua')}</span>}</div>}
      </div>
    </Modal>
  );
}

function EmoteModal({ onClose }: { onClose: () => void }) {
  const owned = (me.value?.owned ?? ['emote.gg', 'emote.nice', 'emote.think', 'emote.hurry']).filter((i) => i.startsWith('emote.'));
  return (
    <Modal title={tr('Say something', 'Kuch bolo')} onClose={onClose}>
      <div class="emote-grid">
        {owned.map((id) => <button class="emote-btn" key={id} onClick={() => { void act('table.emote', { emote: id.slice(6) }); onClose(); }}><Art name={'em-' + id.slice(6)} size={56} />{ITEM[id]?.p.text}</button>)}
      </div>
      <p class="muted small center">{tr('More are in the Shop.', 'Aur bhi Shop mein hain.')}</p>
    </Modal>
  );
}
