import { useState } from 'react';
import type { Mode } from '@shanhai/shared';
import { getToken, nameMemory, roomMemory, socket } from '../socket';

export default function Home({ onError }: { onError: (m: string) => void }) {
  const [name, setName] = useState(nameMemory.get());
  const [code, setCode] = useState(new URLSearchParams(location.search).get('room') ?? '');
  const [mode, setMode] = useState<Mode>('1v1');
  const [tutorial, setTutorial] = useState(true);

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
    socket.emit('createRoom', { name: name.trim(), mode, tutorial, token: getToken() }, (r) => {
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
      <p className="tagline">從山海經中召喚三隻大型異獸，配上小型異獸道具，以招式、換位、屬性相剋與山川場地擊敗對手。</p>

      <div className="panel">
        <label>
          暱稱
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={12} placeholder="例如：山海旅人" />
        </label>
      </div>

      <div className="home-grid">
        <div className="panel">
          <h2>建立房間</h2>
          <div className="mode-pick">
            <button className={mode === '1v1' ? 'on' : ''} onClick={() => setMode('1v1')}>
              1 對 1<small>2 人 · 約 15 分鐘</small>
            </button>
            <button className={mode === '2v2' ? 'on' : ''} onClick={() => setMode('2v2')}>
              2 對 2<small>4 人分兩隊 · 約 20–30 分鐘</small>
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={tutorial} onChange={(e) => setTutorial(e.target.checked)} />
            開局先進行一輪新手示範回合
          </label>
          <button className="primary" onClick={create}>
            建立
          </button>
        </div>

        <div className="panel">
          <h2>加入房間</h2>
          <label>
            房間代碼
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={4}
              placeholder="ABCD"
              className="code-input"
            />
          </label>
          <button className="primary" onClick={join}>
            加入
          </button>
        </div>
      </div>
    </div>
  );
}
