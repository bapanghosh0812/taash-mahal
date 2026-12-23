import { render, type ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import '@fontsource/rozha-one';
import '@fontsource-variable/anek-latin';
import '@fontsource/tiro-devanagari-hindi';
import '@fontsource/tiro-bangla';
import '@fontsource/noto-serif-malayalam/malayalam-400.css';
import './ui.css';
import './app.css';
import './pages.css';
import './clarity.css';
import './khaas.css';
import { StageHost, stage, stageError } from './three/host';
import { Icon } from './ui/icons';
import { conn, kickedReason, me, rewards, screen, toasts } from './store';
import { w } from './words';
import { act, connect, reconnectNow, setPreviewHandler } from './net';
import { platform } from './platform';
import { setAdMute } from './audio';
import { Lobby } from './screens/Lobby';
import { Table } from './screens/Table';
import { Shop } from './screens/Shop';
import { Leaders, Missions, Private, Profile, RewardModal, Rules, Settings, Tourneys, Trophies } from './screens/Meta';
import { Btn } from './ui/bits';
import { isLocal, startPractice } from './practice';
import { lastGame } from './store';
import { tr } from './i18n';

function App() {
  const m = me.value;
  useEffect(() => {
    if (!m) return;
    platform.loadingFinished();
    const code = new URLSearchParams(location.search).get('table');
    if (code && !m.activeTableId) void act('private.join', { code });
  }, [!!m]);

  const s = screen.value;
  const note = (title: string, text: ComponentChildren, more?: ComponentChildren) => <div class="splash"><div class="splash-in"><Logo /><h2>{title}</h2><p>{text}</p>{more}</div></div>;
  let body: ComponentChildren;
  if (stageError.value) body = note(tr('The 3D view did not open', '3D nahi khul paaya'), stageError.value, <div class="row-btns"><Btn onClick={() => location.reload()}>{tr('Try again', 'Phir koshish karo')}</Btn></div>);
  else if (conn.value === 'kicked') body = note(tr('Signed out here', 'Yahan se bahar ho gaye'), kickedReason.value, <div class="row-btns"><Btn onClick={() => location.reload()}>{tr('Open again', 'Phir kholo')}</Btn></div>);
  else if (!m && isLocal() && s === 'game') body = <Table />;
  else if (!m && conn.value === 'offline') body = note(tr('No connection to the game', 'Game se connection nahi hai'), tr('We keep trying. You can play against the computer until it is back.', 'Hum koshish kar rahe hain. Tab tak computer ke saath khel sakte ho.'), <div class="row-btns"><Btn kind="glass" onClick={reconnectNow}>{tr('Try now', 'Abhi koshish karo')}</Btn><Btn onClick={() => startPractice(lastGame.value)}>{tr('Practice offline', 'Computer ke saath khelo')}</Btn></div>);
  else if (!m || !stage.value) body = <div class="splash"><div class="splash-in"><Logo /><div class="arr-bar"><i class="run" /></div><p>{tr('Laying the cards', 'Patte lag rahe hain')}</p></div></div>;
  else body = (
    <>
      {s === 'lobby' && <Lobby />}
      {s === 'game' && <Table />}
      {s === 'shop' && <Shop />}
      {s === 'tourneys' && <Tourneys />}
      {s === 'missions' && <Missions />}
      {s === 'trophies' && <Trophies />}
      {s === 'leaders' && <Leaders />}
      {s === 'profile' && <Profile />}
      {s === 'private' && (m.activeTableId ? <Table /> : <Private />)}
      {s === 'rules' && <Rules />}
      {s === 'settings' && <Settings />}
      {conn.value === 'offline' && <div class="offline" role="status"><Icon name="clock" size={18} /> {tr('Connection lost. Joining again', 'Connection toota. Phir jud rahe hain')}</div>}
      {rewards.value[0] && s !== 'game' && <RewardModal {...rewards.value[0]} onClose={() => (rewards.value = rewards.value.slice(1))} />}
    </>
  );
  return (
    <div class={'app at-' + s}>
      <StageHost />
      {s !== 'lobby' && s !== 'game' && <div class="veil" />}
      {body}
      <div class="toasts" role="status">{toasts.value.map((t) => <div class={'toast ' + t.kind} key={t.id}>{w(t.text)}</div>)}</div>
    </div>
  );
}

/** The sign over the door: painted letters on a lacquered board. */
export function Logo() { return <div class="logo" aria-label="Taash Mahal"><span>Taash</span><span>Mahal</span></div>; }

platform.onAd = (on) => setAdMute(on);
if (import.meta.env.VITE_PREVIEW) {
  void import('./preview').then(({ startPreview, previewCall }) => { setPreviewHandler(previewCall); startPreview(); });
} else {
  void platform.init().then(() => connect());
}
render(<App />, document.getElementById('app')!);
