import { useState } from 'react';
import { RULES, STRATEGIES, getBeast, getItem, type RoomView, type Strategy } from '@shanhai/shared';
import { socket } from '../socket';
import { BeastCard, CardDetail, ItemCard, moveText } from '../components/Card';
import { WaitingFor } from './Lead';
import DeckPicker from './DeckPicker';

export default function Draft({ view, onError }: { view: RoomView; onError: (m: string) => void }) {
  const [beasts, setBeasts] = useState<string[]>([]);
  const [items, setItems] = useState<(string | null)[]>([null, null, null]);
  const [slot, setSlot] = useState(0);
  const [step, setStep] = useState<'decks' | 'beasts' | 'items'>('decks');
  const [detail, setDetail] = useState<string | null>(null);
  const me = view.seats.find((s) => s.id === view.you)!;
  const n = RULES.teamSize;

  if (!view.draft) return null;
  if (me.ready) return <WaitingFor view={view} what="其他玩家選牌組" />;
  if (step === 'decks') {
    return <DeckPicker onCustom={() => setStep('beasts')} onError={onError} />;
  }

  const toggleBeast = (id: string) =>
    setBeasts((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < n ? [...cur, id] : cur));

  const assignItem = (id: string) => {
    const next = items.map((x) => (x === id ? null : x));
    next[slot] = items[slot] === id ? null : id;
    setItems(next);
    const empty = next.findIndex((x) => x === null);
    if (empty >= 0) setSlot(empty);
  };

  const submit = () =>
    socket.emit('submitDraft', { beasts, items: items as string[] }, (r) => {
      if (!r.ok && r.error) onError(r.error);
    });

  if (step === 'beasts') {
    const hand = view.draft.beasts;
    const groups = (Object.keys(STRATEGIES) as Strategy[]).map((key) => ({
      ...STRATEGIES[key],
      cards: hand.filter((id) => getBeast(id).strategy === key),
    })).filter((group) => group.cards.length >= n);
    return (
      <div className="draft">
        <div className="step-head">
          <button className="link" onClick={() => setStep('decks')}>‹ 返回預組牌組</button>
          <h2>選出 {n} 隻大型異獸</h2>
          <p className="muted">點流派選好三隻，或自由混搭。點已選卡片可移除。</p>
        </div>
        <div className="strategy-picks">
          {groups.map(({ name, tip, cards }) => (
            <button key={name} type="button" aria-pressed={cards.every((id) => beasts.includes(id))}
              onClick={() => setBeasts(cards.slice(0, n))}>
              <b>{name}</b>
              <span>{cards.slice(0, n).map((id) => getBeast(id).name).join(' · ')}</span>
              <small>{tip}</small>
            </button>
          ))}
        </div>
        <div className="card-grid">
          {view.draft.beasts.map((id, i) => (
            <div key={id} className="grid-cell">
              <BeastCard
                cardId={id}
                size="lg"
                full
                anim="deal"
                delay={i * 70}
                selected={beasts.includes(id)}
                badge={beasts.includes(id) ? String(beasts.indexOf(id) + 1) : undefined}
                onClick={() => toggleBeast(id)}
              />
              <button className="link small" onClick={() => setDetail(id)}>
                詳情
              </button>
            </div>
          ))}
        </div>
        <div className="bottom-bar">
          <div className="picked-row">
            {Array.from({ length: n }, (_, i) => (
              <span key={i} className={`picked ${beasts[i] ? 'on' : ''}`}>
                {beasts[i] ? getBeast(beasts[i]).name : '—'}
              </span>
            ))}
          </div>
          <button className="btn primary wide big" disabled={beasts.length !== n} onClick={() => setStep('items')}>
            下一步：裝備道具
          </button>
        </div>
        {detail && <CardDetail cardId={detail} onClose={() => setDetail(null)} />}
      </div>
    );
  }

  return (
    <div className="draft">
      <div className="step-head">
        <span className="step-no">2 / 2</span>
        <h2>為每隻異獸裝備一隻小型異獸</h2>
        <p className="muted">先選裝備者，再點小型異獸。助戰每隻每局一次，隨招式發動。</p>
      </div>
      <div className="equip-slots">
        {beasts.map((b, i) => (
          <button
            key={b}
            className={`equip-slot el-${getBeast(b).element} ${slot === i ? 'on' : ''}`}
            aria-pressed={slot === i}
            aria-label={`${getBeast(b).name}：${items[i] ? getItem(items[i]!).name : '尚未裝備'}`}
            onClick={() => setSlot(i)}
          >
            <span className="es-name">{getBeast(b).name}</span>
            <span className={`es-item ${items[i] ? 'has' : ''}`}>{items[i] ? getItem(items[i]!).name : '＋ 道具'}</span>
          </button>
        ))}
      </div>
      <div className="strategy-note">
        <b>{getBeast(beasts[slot]).name}</b> · {STRATEGIES[getBeast(beasts[slot]).strategy].tip}
        {getBeast(beasts[slot]).moves.filter((m) => m.combo).map((m) =>
          <div key={m.id}>{m.name} · {moveText(m)}</div>
        )}
        {!beasts.some((id) => getBeast(id).moves.some((m) => m.combo === 'bury')) &&
          <div>本隊沒有填海招式，無法消耗木石。</div>}
      </div>
      <div className="card-grid items">
        {view.draft.items.map((id, i) => {
          const at = items.indexOf(id);
          return (
            <ItemCard
              key={id}
              itemId={id}
              delay={i * 60}
              selected={at >= 0}
              badge={at >= 0 ? getBeast(beasts[at]).name : undefined}
              onClick={() => assignItem(id)}
            />
          );
        })}
      </div>
      <div className="bottom-bar row">
        <button className="btn" onClick={() => setStep('beasts')}>
          上一步
        </button>
        <button className="btn primary big grow" disabled={items.some((x) => !x)} onClick={submit}>
          確定隊伍
        </button>
      </div>
    </div>
  );
}
