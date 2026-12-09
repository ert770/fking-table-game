import { useState } from 'react';
import type { Mode } from '@shanhai/shared';
import { getToken, nameMemory, roomMemory, socket } from '../socket';

export default function Home({ onError, onRules }: { onError: (m: string) => void; onRules: () => void }) {
  const [name, setName] = useState(nameMemory.get());
  const [code, setCode] = useState(new URLSearchParams(location.search).get('room') ?? '');
  const [mode, setMode] = useState<Mode>('1v1');

  const needName = () => {
    if (!name.trim()) {
      onError('請先輸入暱稱');
      return true;
    }
    nameMemory.set(name.trim());
    return false;
  };

  const create = () => {
    if (needName()) return;
    socket.emit('createRoom', { name: name.trim(), mode, token: getToken() }, (r) => {
      if (r.ok) roomMemory.set(r.code);
      else onError(r.error);
    });
  };

  const join = () => {
    if (needName()) return;
    if (!code.trim()) return onError('請輸入房間代碼');
    socket.emit('joinRoom', { name: name.trim(), code: code.trim().toUpperCase(), token: getToken() }, (r) => {
      if (r.ok) roomMemory.set(code.trim().toUpperCase());
      else onError(r.error);
    });
  };

  return (
    <div className="home">
      <div className="logo">
        <div className="logo-main">山海異獸</div>
        <div className="logo-sub">對 戰</div>
      </div>

      <input
        className="field name-field"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={12}
        placeholder="輸入你的暱稱"
      />

      <div className="mode-tiles">
        <button className={`tile ${mode === '1v1' ? 'on' : ''}`} onClick={() => setMode('1v1')}>
          <span className="tile-big">1 對 1</span>
          <span className="tile-sub">2 人 · 約 15 分鐘</span>
        </button>
        <button className={`tile ${mode === '2v2' ? 'on' : ''}`} onClick={() => setMode('2v2')}>
          <span className="tile-big">2 對 2</span>
          <span className="tile-sub">4 人分兩隊</span>
        </button>
      </div>
      <button className="btn primary wide big" onClick={create}>
        建立房間
      </button>

      <div className="divider">
        <span>或加入朋友的房間</span>
      </div>

      <div className="join-row">
        <input
          className="field code-field"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={4}
          placeholder="代碼"
        />
        <button className="btn" onClick={join}>
          加入
        </button>
      </div>

      <button className="link" onClick={onRules}>
        規則說明
      </button>
    </div>
  );
}
