import { useEffect, useState } from 'react';
import type { RoomView } from '@shanhai/shared';
import { getToken, nameMemory, roomMemory, socket } from './socket';
import Home from './screens/Home';
import Lobby from './screens/Lobby';
import Draft from './screens/Draft';
import Lead from './screens/Lead';
import Battle from './screens/Battle';
import Rules from './screens/Rules';

function screenKey(view: RoomView | null): string {
  if (!view) return 'home';
  return view.phase === 'battle' || view.phase === 'replace' || view.phase === 'ended' ? 'battle' : view.phase;
}

export default function App() {
  const [view, setView] = useState<RoomView | null>(null);
  const [connected, setConnected] = useState(socket.connected);
  const [toast, setToast] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      // 斷線重連或重新整理：自動回到原本的房間
      const code = roomMemory.get();
      if (code) {
        socket.emit('joinRoom', { code, name: nameMemory.get(), token: getToken() }, (r) => {
          if (!r.ok) {
            roomMemory.clear();
            setView(null);
          }
        });
      }
    };
    const onDisconnect = () => setConnected(false);
    const onRoom = (v: RoomView) => {
      setView(v);
      roomMemory.set(v.code);
    };
    const onError = (msg: string) => setToast(msg);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room', onRoom);
    socket.on('error', onError);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room', onRoom);
      socket.off('error', onError);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const leave = () => {
    socket.emit('leaveRoom');
    roomMemory.clear();
    setView(null);
  };

  let screen;
  if (!view) screen = <Home onError={setToast} onRules={() => setShowRules(true)} />;
  else if (view.phase === 'lobby') screen = <Lobby view={view} onError={setToast} />;
  else if (view.phase === 'draft') screen = <Draft view={view} onError={setToast} />;
  else if (view.phase === 'lead') screen = <Lead view={view} onError={setToast} />;
  else screen = <Battle view={view} onError={setToast} />;

  return (
    <div className="app">
      {view && (
        <header className="topbar">
          <button className="icon-btn" onClick={leave} aria-label="離開房間">
            ‹
          </button>
          <span className="topbar-title">
            房間 <b>{view.code}</b> · {view.mode === '1v1' ? '1 對 1' : '2 對 2'}
          </span>
          <button className="icon-btn" onClick={() => setShowRules(true)} aria-label="規則">
            ?
          </button>
        </header>
      )}
      {!connected && <div className="offline">連線中斷，重新連線中…</div>}
      <main className="stage">
        {/* 對戰、替補、結束共用同一個畫面：擊倒後切到替補階段時不重建，攻擊動畫才會播完 */}
        <div className="screen" key={screenKey(view)}>
          {screen}
        </div>
      </main>
      {showRules && <Rules onClose={() => setShowRules(false)} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
