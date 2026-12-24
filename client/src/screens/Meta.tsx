import { useEffect, useState } from 'preact/hooks';
import { me, saveSettings, screen, serverNow, settings, toast } from '../store';
import { act } from '../net';
import { sfx } from '../audio';
import { Art, Icon } from '../ui/icons';
import { AVATAR_NAMES, Avatar, Btn, CoinIcon, Coins, Countdown, Header, Modal, RankBadge, fmt, short } from '../ui/bits';
import { ACHIEVEMENTS, MISSIONS } from '../../../shared/src/progress';
import { TIERS, tierOf, tierProgress } from '../../../shared/src/ranks';
import { levelFromXp } from '../../../shared/src/economy';
import { TOURNEYS } from '../../../shared/src/tourney';
import type { LeaderRow, TourneyView } from '../../../shared/src/protocol';
import { GAME_INFO, VARIANTS, gameInfo } from '../../../shared/src/games';
import type { GameId } from '../../../shared/src/games/types';
import { BOARDS } from '../boards';
import { lastGame } from '../store';
import { useBackdrop } from './Lobby';
import { CardsPick, LangPick, SpeedPick } from '../ui/caller';
import { lessonOf } from '../learn';
import { startLearning } from '../practice';
import { tr } from '../i18n';
import { w } from '../words';
import { RulesBody } from './Table';
import { photoOf } from '../three/places';
import { platform } from '../platform';
import { READY } from '../../../shared/src/cast';
import { ALONE, FREE_SEATS, PORTAL } from '../portal';

const back = () => (screen.value = 'lobby');
/** a round medal for the first three places, the number for the rest */
const Medal = ({ n }: { n: number }) => (n <= 3 ? <span class={'medal m' + n}>{n}</span> : <span class="lb-n">{n}</span>);

/* ---------------- missions ---------------- */

/** the picture on a mission's stub, by what it asks for */
const missionArt = (id: string) => (id === 'friends' ? 'friends' : id === 'emote' ? 'em-chai' : id === 'hightable' ? 'crown' : id === 'hands3' ? 'chest' : /^(top2x3|bids5|bigbid|aces4|tricks25|trump5|cap3)$/.test(id) ? 'medal' : /^(win|cb1|sol1|ludo1|rangoli1|rummy1|poker1|tp1|twentynine1)/.test(id) ? 'trophy' : 'letter');

export function Missions() {
  const m = me.value!;
  const reset = (() => { const d = new Date(serverNow() + 330 * 60_000); d.setUTCHours(24, 0, 0, 0); return d.getTime() - 330 * 60_000 - (serverNow() - Date.now()); })();
  return (
    <div class="page fit">
      <Header title={tr('Daily missions', 'Aaj ke mission')} onBack={back} right={<Countdown at={reset} prefix={tr('New in ', 'Naye: ')} />} />
      <div class="missions">
        {m.missions.map((x) => {
          const done = x.progress >= x.target;
          return (
            <div class={'mission t' + (MISSIONS.find((q) => q.id === x.id)?.tier ?? 0) + (x.claimed ? ' claimed' : done ? ' done' : '')} key={x.id}>
              <span class="mi-stub"><Art name={missionArt(x.id)} size={66} /></span>
              <div class="mi-txt"><b>{w(x.text)}</b>
                <div class="bar"><em style={{ width: `${(x.progress / x.target) * 100}%` }} /></div>
                <small>{tr(`${Math.min(x.progress, x.target)} of ${x.target}`, `${x.target} mein ${Math.min(x.progress, x.target)}`)}</small>
              </div>
              <div class="mi-rew"><Coins n={x.reward} />
                {x.claimed ? <span class="tagx">{tr('Claimed', 'Mil gaya')}</span> : <Btn small disabled={!done} onClick={async () => { const r = await act('mission.claim', { id: x.id }); if (r) sfx.coin(); }}>{tr('Claim', 'Lo')}</Btn>}
              </div>
            </div>
          );
        })}
      </div>
      <p class="center small">{tr('New missions come every day at midnight, India time.', 'Roz raat 12 baje naye mission aate hain.')}</p>
    </div>
  );
}

/* ---------------- trophies ---------------- */

export function Trophies() {
  const m = me.value!;
  const groups: [string, string][] = [['play', tr('Playing', 'Khelna')], ['skill', tr('Skill', 'Hunar')], ['collect', tr('Collection', 'Jodna')], ...(ALONE ? [] : [['tourney', 'Tournament'] as [string, string]])];
  const got = new Set(m.achievements);
  return (
    <div class="page">
      <Header title={tr('Trophies', 'Trophy')} onBack={back} right={<span class="head-note">{tr(`${got.size} of ${ACHIEVEMENTS.length} won`, `${ACHIEVEMENTS.length} mein se ${got.size} jeeti`)}</span>} />
      {groups.map(([g, label]) => (
        <section class="troph-sec">
          <h3>{label}</h3>
          <div class="troph-grid">
            {ACHIEVEMENTS.filter((a) => a.group === g).map((a) => (
              <div class={'trophy' + (got.has(a.id) ? ' got' : '')} key={a.id}>
                <Art name={'tr-' + a.group} size={72} />
                <b>{a.name}</b>
                <small>{w(a.text)}</small>
                {a.reward > 0 && <span class="tr-rew"><CoinIcon size={16} />{short(a.reward)}</span>}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/* ---------------- leaderboard ---------------- */

export function Leaders() {
  const [data, setData] = useState<{ rows: LeaderRow[]; me: LeaderRow } | null>(null);
  useEffect(() => { void act<{ rows: LeaderRow[]; me: LeaderRow }>('leaderboard').then(setData); }, []);
  const m = me.value!;
  const row = (r: LeaderRow) => (
    <div class={'lb-row' + (r.me ? ' me' : '')} key={r.rank}>
      <Medal n={r.rank} />
      <Avatar avatar={r.avatar} frame={r.frame} size={40} />
      <span class="lb-name">{r.name}{r.title && <small>{r.title}</small>}</span>
      <RankBadge rp={r.rp} small />
      <span class="lb-rp">{fmt(r.rp)} RP</span>
    </div>
  );
  return (
    <div class="page fit">
      <Header title={tr('Rankings', 'Rank ki list')} onBack={back} />
      <div class="rank-ladder">
        {TIERS.map((t) => (
          <div class={'rung' + (tierOf(m.rp).id === t.id ? ' on' : '')} style={{ color: t.color }}>
            <RankBadge rp={t.min} small /><b>{t.name}</b><small>{fmt(t.min)} RP</small>
          </div>
        ))}
      </div>
      <div class="next-rank"><i class="bar"><em style={{ width: `${tierProgress(m.rp) * 100}%` }} /></i><p>{ALONE ? tr(`Win at the tables to gain rank points. Higher ranks open the later tables. You are ${Math.round(tierProgress(m.rp) * 100)}% of the way to the next rank.`, `Table pe jeeto toh rank point badhte hain. Rank badhne pe aage ki table khulti hain. Agli rank tak tum ${Math.round(tierProgress(m.rp) * 100)}% pahunch gaye.`) : tr(`Win at coin tables to gain rank points. Master and Grandmaster players can enter the monthly Grand Finale. You are ${Math.round(tierProgress(m.rp) * 100)}% of the way to the next rank.`, `Coin table pe jeeto toh rank point badhte hain. Master aur Grandmaster mahine ke Grand Finale mein khel sakte hain. Agli rank tak tum ${Math.round(tierProgress(m.rp) * 100)}% pahunch gaye.`)}</p></div>
      {!ALONE && <div class="lb">
        {data ? data.rows.map(row) : <div class="spinner" />}
        {data && !data.rows.some((r) => r.me) && <><div class="lb-gap" />{row(data.me)}</>}
      </div>}
      {!ALONE && (data as { note?: string } | null)?.note && <p class="tiny">{w((data as { note?: string }).note!)}</p>}
    </div>
  );
}

/* ---------------- tournaments ---------------- */

const KIND_CLS: Record<string, string> = { weekly: 'wk', monthly: 'mo', yearly: 'yr' };

export function Tourneys() {
  const [list, setList] = useState<TourneyView[] | null>(null);
  const load = () => void act<TourneyView[]>('tourney.list').then((l) => l && setList(l));
  useEffect(() => { load(); const i = setInterval(load, 15_000); return () => clearInterval(i); }, []);
  useBackdrop(null, 'agra', true);
  const skew = serverNow() - Date.now();
  const live = (list ?? []).filter((t) => t.status !== 'done' && t.status !== 'cancelled');
  const past = (list ?? []).filter((t) => t.status === 'done');
  const order = { weekly: 0, monthly: 1, yearly: 2 };
  return (
    <div class="page">
      <Header title={tr('Tournaments', 'Tournament')} onBack={back} />
      <div class="t-list">
        {!list && <div class="spinner" />}
        {live.sort((a, b) => order[a.kind] - order[b.kind]).map((t) => (
          <article class={'t-card ' + KIND_CLS[t.kind]} key={t.id}>
            <Art name={'cup-' + t.kind} size={132} class="t-cup" />
            <h3>{t.title}</h3>
            <p class="t-blurb">{w(t.blurb)}</p>
            <div class="t-facts">
              <span><small>Entry</small>{t.entry ? <Coins n={t.entry} /> : <b>{tr('Free', 'Free')}</b>}</span>
              <span><small>{tr('Prize pool', 'Kul inaam')}</small><Coins n={t.pool} /></span>
              <span><small>{tr('Players', 'Khiladi')}</small><b>{t.registered} / {t.maxPlayers}</b></span>
              <span><small>{t.status === 'running' ? tr('Now', 'Abhi') : tr('Starts in', 'Shuru hoga')}</small>{t.status === 'running' ? <b class="live">{t.stage ?? 'Live'}</b> : <b><Countdown at={t.startsAt - skew} /></b>}</span>
            </div>
            <p class="t-special">{t.kind === 'yearly' ? tr(<>The winner's special prize is <b>{w(t.specialPrize ?? "")}</b>. Every player gets 25,000 coins and the Mega card back.</>, <>Jeetne wale ka khaas inaam: <b>{w(t.specialPrize ?? "")}</b>. Har khiladi ko 25,000 coin aur Mega wali card back.</>) : t.kind === 'monthly' ? tr('The final table wins the Grand Finale Seal card back. The winner gets the Grand Champion frame and title.', 'Final table ko Grand Finale wali card back. Jeetne wale ko Grand Champion ka frame aur title.') : tr('The winner gets the Weekly Champion frame and title, and a seat in the yearly Mega Championship.', 'Jeetne wale ko Weekly Champion ka frame aur title, aur saal ke Mega Championship mein jagah.')}</p>
            {!!t.stages?.length && <ol class="t-stages">{t.stages.map((s) => <li key={s.name}><b>{s.name}</b>{s.tables > 1 ? tr(`${s.tables} tables`, `${s.tables} table`) : '1 table'}</li>)}</ol>}
            <div class="t-act">
              {t.status === 'running'
                ? (t.youRegistered ? <Btn onClick={() => void act('table.rejoin').then((r) => r === null || (screen.value = 'game'))}>{tr('Go to my table', 'Meri table pe jao')}</Btn> : <span>{tr('Registration is closed', 'Naam likhna band')}</span>)
                : t.youRegistered
                  ? <><span class="in-tag"><Icon name="check" size={18} /> {tr('You are in', 'Tumhara naam hai')}</span>{t.status === 'open' && <Btn small kind="ghost" onClick={async () => { await act('tourney.unregister', { id: t.id }); load(); }}>{t.entry ? tr('Leave and get the entry back', 'Naam hatao, entry wapas') : tr('Leave', 'Naam hatao')}</Btn>}</>
                  : t.status !== 'open'
                    ? <span>{tr('Opens in', 'Khulega')} <Countdown at={t.opensAt - skew} /></span>
                    : !t.youEligible
                      ? <span class="t-lock"><Icon name="lock" size={18} /> {w(t.whyNot ?? "")}</span>
                      : <Btn onClick={async () => { const r = await act('tourney.register', { id: t.id }); if (r !== null) { sfx.coin(); toast(tr(`You are in ${t.title}!`, `${t.title} mein tumhara naam aa gaya!`), 'good'); load(); } }}>{t.entry ? <>{tr('Join for', 'Khelo')} <CoinIcon size={20} />{short(t.entry)}</> : tr('Join for free', 'Free mein khelo')}</Btn>}
            </div>
          </article>
        ))}
        {past.length > 0 && <h3 class="sec-h">{tr('Recent winners', 'Pichhle vijeta')}</h3>}
        {past.map((t) => (
          <div class="t-past" key={t.id}>
            <b>{t.title}</b>
            <div>{t.winners?.slice(0, 4).map((w) => <span key={w.place}><Medal n={w.place} /> {w.name} <Coins n={w.prize} /></span>)}</div>
          </div>
        ))}
      </div>
      <p class="small center">{tr(`Tournament tables are played live. If you are away when your table starts, the computer plays for you until you come back. The computer fills open seats and never advances. With fewer than 2 players a tournament is cancelled and entries are returned. The Grand Finale needs ${TIERS.find((x) => x.id === TOURNEYS.monthly.minTier)?.name} rank.`, `Tournament live khela jaata hai. Table shuru hone pe tum na ho toh computer tumhari jagah khelega, jab tak tum aao. Khaali jagah computer baithta hai par aage nahi badhta. 2 se kam log hue toh tournament cancel, entry wapas. Grand Finale ke liye ${TIERS.find((x) => x.id === TOURNEYS.monthly.minTier)?.name} rank chahiye.`)}</p>
    </div>
  );
}

/* ---------------- private tables ---------------- */

export function Private() {
  const [code, setCode] = useState(new URLSearchParams(location.search).get('table') ?? '');
  const [game, setGame] = useState<GameId>(lastGame.value === 'solitaire' ? 'callbreak' : lastGame.value);
  const kinds = VARIANTS[game]; const [kind, setKind] = useState<string>(); const now = kinds?.find((k) => k.id === kind) ?? kinds?.[0];
  return (
    <div class="page narrow fit">
      <Header title={tr('Play with friends', 'Doston ke saath khelo')} onBack={back} />
      <div class="pv-cards">
        <div class="panel">
          <h3>{tr('Create a table', 'Table banao')}</h3>
          <p>{tr('You get a code to share. Start any time, and the computer fills the open seats.', 'Ek code milega, dost ko bhejo. Jab chaho shuru karo, khaali jagah computer baithega.')}</p>
          <div class="game-chips">{GAME_INFO.filter((g) => g.id !== 'solitaire').map((g) => <button key={g.id} class={game === g.id ? 'on' : ''} onClick={() => setGame(g.id)}><img src={photoOf(g.id)} alt="" />{g.name}</button>)}</div>
          {kinds && <div class="ts-kinds"><div class="seg">{kinds.map((k) => <button key={k.id} class={now?.id === k.id ? 'on' : ''} onClick={() => setKind(k.id)}>{k.name}</button>)}</div><small>{w(now?.note ?? '')}</small></div>}
          <Btn onClick={() => void act('private.create', { game, variant: now?.id })}>{tr('Create table', 'Table banao')}</Btn>
        </div>
        <div class="panel">
          <h3>{tr('Join with a code', 'Code se aao')}</h3>
          <p>{tr('Type the 6 letters your friend sent you.', 'Dost ne jo 6 akshar bheje woh likho.')}</p>
          <input class="code-in" maxLength={6} placeholder="ABC123" value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase())} />
          <Btn disabled={code.trim().length !== 6} onClick={() => void act('private.join', { code })}>{tr('Join table', 'Table pe baitho')}</Btn>
        </div>
      </div>
      <p class="small center">{tr('Private tables are just for fun, with no coins and no rank change. Missions and trophies still count.', 'Private table sirf maze ke liye: coin aur rank nahi badalte. Mission aur trophy phir bhi ginte hain.')}</p>
    </div>
  );
}

/* ---------------- profile ---------------- */

export function Profile() {
  const m = me.value!;
  const [name, setName] = useState(m.name);
  const [pick, setPick] = useState(false);
  const lvl = levelFromXp(m.xp);
  const s = m.stats;
  const stat = (label: string, v: number | string) => <div class="stat"><b>{typeof v === 'number' ? fmt(v) : v}</b><small>{label}</small></div>;
  return (
    <div class="page narrow">
      <Header title={tr('Profile', 'Mera profile')} onBack={back} />
      <div class="prof-head">
        <button class="prof-av" onClick={() => setPick(true)}><Avatar avatar={m.avatar} frame={m.equip.frame} size={110} /><span class="edit"><Icon name="edit" size={18} /></span></button>
        <div class="prof-main">
          <div class="name-edit">
            <input value={name} maxLength={16} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
            {name !== m.name && <Btn small onClick={() => void act('profile.name', { name })}>{tr('Save', 'Save karo')}</Btn>}
          </div>
          <div class="prof-rank"><RankBadge rp={m.rp} /> <span>{fmt(m.rp)} RP, {tr('level', 'level')} {lvl.level}</span></div>
          {m.titles.length > 0 && (
            <select value={m.title} onChange={(e) => void act('profile.title', { title: (e.target as HTMLSelectElement).value })}>
              <option value="">{tr('No title', 'Koi title nahi')}</option>
              {m.titles.map((t) => <option value={t}>{t}</option>)}
            </select>
          )}
        </div>
      </div>
      <div class="stats">
        {stat(tr('Games', 'Game khele'), s.games)}{stat(tr('Wins', 'Jeete'), s.wins)}{stat(tr('Win rate', 'Jeet ka hissa'), s.games ? Math.round((s.wins / s.games) * 100) + '%' : '-')}
        {stat(tr('Tricks', 'Haath'), s.tricks)}{!FREE_SEATS && stat(tr('Hands won', 'Pot jeete'), s.handsWon ?? 0)}{stat(tr('Best streak', 'Lagataar jeet'), s.bestStreak)}
        {!ALONE && stat(tr('Tournaments', 'Tournament'), s.tourneyPlayed)}{!ALONE && stat(tr('Finals', 'Final'), s.tourneyFinals)}{stat(tr('Trophies', 'Trophy'), m.achievements.length)}
      </div>
      <div class="per-game">
        {GAME_INFO.map((g) => {
          const pg = s.per?.[g.id];
          return <div class="pg-row" key={g.id}><img src={photoOf(g.id)} alt="" /><b>{g.name}</b><span>{pg ? tr(`${pg.g} played, ${pg.w} won`, `${pg.g} khele, ${pg.w} jeete`) : tr('Not played yet', 'Abhi nahi khela')}</span></div>;
        })}
      </div>
      {m.isGuest && !ALONE && <p class="small center">{tr('You are playing as a guest, and your progress is saved on this device. On CrazyGames, sign in to keep it on every device.', 'Tum guest ho, sab kuch isi phone ya computer pe save hai. CrazyGames pe sign in karoge toh har jagah milega.')}</p>}
      {pick && (
        <Modal title={tr('Who are you today?', 'Aaj tum kaun ho?')} onClose={() => setPick(false)} wide>
          <div class="av-grid">{AVATAR_NAMES.map((n, i) => READY.includes(i) && <button key={n} class={i === m.avatar ? 'on' : ''} onClick={async () => { await act('profile.avatar', { avatar: i }); setPick(false); }}><Avatar avatar={i} size={84} /><span>{n}</span></button>)}</div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------- settings and rules ---------------- */

export function Settings() {
  const st = settings.value;
  const row = (label: string, on: boolean, set: (v: boolean) => void, hint?: string) => (
    <label class="set-row"><span>{label}{hint && <small>{hint}</small>}</span><input type="checkbox" checked={on} onChange={(e) => { set((e.target as HTMLInputElement).checked); sfx.click(); }} /><i class="switch" /></label>
  );
  const Q = [['auto', tr('Automatic', 'Apne aap')], ['high', tr('Best looking', 'Sabse sundar')], ['mid', tr('Balanced', 'Beech ka')], ['low', tr('Lightest', 'Sabse halka')]] as const;
  return (
    <div class="page narrow">
      <Header title={tr('Settings', 'Settings')} onBack={back} />
      <div class="panel">
        <h3>{tr('Language', 'Bhasha')}</h3><LangPick />
        <h3>{tr('Speed of play', 'Khel ki raftaar')}</h3><SpeedPick />
        <h3>{tr('Cards', 'Patte')}</h3><CardsPick />
      </div>
      <div class="panel">
        {row(tr('Sound effects', 'Khel ki awaaz'), st.sound, (v) => saveSettings({ sound: v }))}
        {!PORTAL && row(tr('Sounds of the place', 'Jagah ki awaaz'), st.music, (v) => saveSettings({ music: v }), tr('Birds, water, bells and city sounds', 'Chidiya, paani, ghanti aur sheher'))}
        {row(tr('One-tap play', 'Ek tap mein chaal'), st.oneTap, (v) => saveSettings({ oneTap: v }), tr('Off: tap a card once to lift it and again to play it', 'Band: pehla tap patta uthata hai, doosra khelta hai'))}
        {row(tr('Less motion', 'Kam hilna dulna'), st.reduceMotion, (v) => saveSettings({ reduceMotion: v }), tr('Cards jump to their place, the view stays still', 'Patte seedhe jagah pe, camera sthir'))}
      </div>
      <div class="panel">
        <h3>{tr('Picture quality', 'Tasveer ki quality')}</h3>
        <div class="seg">{Q.map(([k, l]) => <button key={k} class={st.quality === k ? 'on' : ''} onClick={() => { sfx.click(); saveSettings({ quality: k }); }}>{l}</button>)}</div>
        <p class="small">{tr('Choose Lightest if the game feels slow or your phone gets warm. The change shows the next time you open the game.', 'Game dheema lage ya phone garam ho toh sabse halka chuno. Agli baar game kholne pe badlega.')}</p>
      </div>
      <div class="panel">
        <h3>Privacy</h3>
        <p class="small">{ALONE ? tr('Your name, coins, results and settings stay on this device. The game itself sends nothing anywhere and asks for no email or phone number.', 'Tumhara naam, coin, result aur settings isi device pe rehte hain. Game khud kahin kuch nahi bhejta, na email maangta hai na phone number.') : tr('We store a random player ID, your chosen name and avatar, coins, game results and your network address, which helps us stop cheating. We do not collect an email or phone number. CrazyGames players who sign in are linked by their CrazyGames user ID.', 'Hum ek random player ID, tumhara chuna naam aur photo, coin, game ke result aur network address rakhte hain, taaki cheating rok sakein. Email ya phone number nahi lete. CrazyGames pe sign in kiya toh wahan ki user ID se judta hai.')}</p>
        {!ALONE && platform.id === 'web' && <p class="small">{tr('We also count visits to this page: how long you play, which games, phone or computer, and which site you came from. The count has no names in it.', 'Is page pe hum yeh bhi ginte hain ki kitni der khele, kaunse game, phone ya computer, aur kis site se aaye. Is ginti mein kisi ka naam nahi hota.')}</p>}
      </div>
    </div>
  );
}

export function Rules() {
  const [game, setGame] = useState<GameId>(lastGame.value);
  return (
    <div class="page">
      <Header title={tr('How to play', 'Kaise khelte hain')} onBack={back} />
      <div class="game-chips">{GAME_INFO.map((g) => <button key={g.id} class={game === g.id ? 'on' : ''} onClick={() => { sfx.click(); setGame(g.id); }}><img src={photoOf(g.id)} alt="" />{g.name}</button>)}</div>
      <div class="panel rules">
        <h3>{gameInfo(game).name}</h3>
        {lessonOf(game) && <Btn kind="green" onClick={() => { sfx.click(); startLearning(game, lessonOf(game)!.opts); }}><Icon name="bulb" size={20} />{tr('Learn by playing', 'Khel ke seekho')}</Btn>}
        <RulesBody board={BOARDS[game]} />
      </div>
      <div class="two">
        <div class="panel"><h3>Coins</h3><p>{FREE_SEATS ? tr('Every table is free. The first two places win coins, and coins buy new cards, tables and frames in the shop. They are only for play and can never be bought or sold.', 'Har table free hai. Pehle do number ko coin milte hain, jinse dukaan mein naye patte, table aur frame aate hain. Coin sirf khelne ke liye hain, kharide ya beche nahi ja sakte.') : tr('Coin tables take an entry. What you can win depends on the game and is shown before you sit down. Coins are only for play and can never be bought, sold or cashed out.', 'Coin table pe entry lagti hai. Kitna jeet sakte ho woh baithne se pehle dikhta hai. Coin sirf khelne ke liye hain: na kharid sakte ho, na bech sakte ho, na paise mein badal sakte ho.')}</p></div>
        <div class="panel"><h3>{tr('Fair play', 'Imaandari')}</h3><p>{ALONE ? tr('Cards and dice come from the random numbers of your own device. The computer players see only their own cards, exactly like you.', 'Patte aur paasa tumhare device ke random number se aate hain. Computer khiladi sirf apne patte dekhte hain, bilkul tumhari tarah.') : tr('The server shuffles and rolls with a secret key, checks every move, and only ever sends you your own cards. When a game ends the key is shown, so your device can check that the shuffle was never changed. The shield button at the table does this.', 'Patte aur paasa server ek chhupi chaabi se milata hai, har chaal jaanchta hai, aur tumhe sirf tumhare patte bhejta hai. Game khatam hone pe chaabi dikh jaati hai, toh tumhara phone khud jaanch leta hai ki patte badle nahi gaye. Table pe dhaal wala button yahi karta hai.')}</p></div>
      </div>
    </div>
  );
}

export function RewardModal({ title, coins, items, text, onClose }: { title: string; coins?: number; items?: string[]; text?: string; onClose: () => void }) {
  useEffect(() => { sfx.win(); }, []);
  return (
    <Modal onClose={onClose} class="reward-modal">
      <Art name={coins ? 'chest' : 'trophy'} size={150} class="rw-art" />
      <div class="rw-title">{title}</div>
      {text && <p class="center">{text}</p>}
      {!!coins && <div class="rw-coins"><CoinIcon size={40} /> {fmt(coins)}</div>}
      {items && items.length > 0 && <p class="center">{tr(`${items.length === 1 ? '1 new item is' : `${items.length} new items are`} in your collection`, `${items.length} nayi cheez tumhare paas aa gayi`)}</p>}
      <div class="row-btns"><Btn onClick={onClose}>{tr('Collect', 'Lo')}</Btn></div>
    </Modal>
  );
}
