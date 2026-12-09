import { useState } from 'react';
import { RULES, getBeast, getItem, type RoomView } from '@shanhai/shared';
import { socket } from '../socket';
import { BeastCardFull, ItemCardView } from '../components/BeastCard';
import { WaitingFor } from './Lead';

export default function Draft({ view, onError }: { view: RoomView; onError: (m: string) => void }) {
  const [beasts, setBeasts] = useState<string[]>([]);
  const [items, setItems] = useState<(string | null)[]>([null, null, null]);
  const [slot, setSlot] = useState(0);
  const [step, setStep] = useState<'beasts' | 'items'>('beasts');
  const me = view.seats.find((s) => s.id === view.you)!;
  const n = RULES.teamSize;

  if (!view.draft) return null;
  if (me.ready) return <WaitingFor view={view} what="其他玩家選卡" />;

  const toggleBeast = (id: string) =>
    setBeasts((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < n ? [...cur, id] : cur));

  const assignItem = (id: string) => {
    setItems((cur) => {
      const next = cur.map((x) => (x === id ? null : x));
      next[slot] = cur[slot] === id ? null : id;
      return next;
    });
    const nextEmpty = items.findIndex((x, i) => i !== slot && x === null);
    if (items[slot] === null && nextEmpty >= 0) setSlot(nextEmpty);
  };

  const submit = () => {
    socket.emit('submitDraft', { beasts, items: items as string[] }, (r) => {
      if (!r.ok && r.error) onError(r.error);
    });
  };

  if (step === 'beasts') {
    return (
      <div className="draft">
        <div className="phase-title">
          <h2>步驟 1／2：從 8 張候選中選出 {n} 隻大型異獸</h2>
          <div>
            已選 {beasts.length} / {n}
            <button className="primary" disabled={beasts.length !== n} onClick={() => setStep('items')}>
              下一步：裝備小型異獸
            </button>
          </div>
        </div>
        <div className="card-grid">
          {view.draft.beasts.map((id) => (
            <BeastCardFull
              key={id}
              card={getBeast(id)}
              selected={beasts.includes(id)}
              badge={beasts.includes(id) ? `${beasts.indexOf(id) + 1}` : undefined}
              onClick={() => toggleBeast(id)}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="draft">
      <div className="phase-title">
        <h2>步驟 2／2：替每隻大型異獸裝備一隻小型異獸</h2>
        <div>
          <button className="ghost" onClick={() => setStep('beasts')}>
            上一步
          </button>
          <button className="primary" disabled={items.some((x) => !x)} onClick={submit}>
            確定隊伍
          </button>
        </div>
      </div>
      <div className="slots">
        {beasts.map((b, i) => (
          <button key={b} className={`slot ${slot === i ? 'on' : ''}`} onClick={() => setSlot(i)}>
            <b>{getBeast(b).name}</b>
            <span>{items[i] ? `🐾 ${getItem(items[i]!).name}` : '（點下方道具裝備）'}</span>
          </button>
        ))}
      </div>
      <div className="card-grid items">
        {view.draft.items.map((id) => {
          const at = items.indexOf(id);
          return (
            <ItemCardView
              key={id}
              item={getItem(id)}
              selected={at >= 0}
              badge={at >= 0 ? getBeast(beasts[at]).name : undefined}
              onClick={() => assignItem(id)}
            />
          );
        })}
      </div>
    </div>
  );
}
