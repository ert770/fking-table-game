import { useState } from 'react';
import { DECKS, getBeast, type RoomView } from '@shanhai/shared';
import { socket } from '../socket';
import { BeastCard, CardDetail } from '../components/Card';

export function WaitingFor({ view, what }: { view: RoomView; what: string }) {
  const pending = view.seats.filter((s) => !s.ready).map((s) => s.name);
  return (
    <div className="waiting-screen">
      <div className="spinner" />
      <div>已送出，等待{what}…</div>
      {pending.length > 0 && <div className="muted small">尚未完成：{pending.join('、')}</div>}
    </div>
  );
}

export default function Lead({ view, onError }: { view: RoomView; onError: (m: string) => void }) {
  const [pick, setPick] = useState<number | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const me = view.seats.find((s) => s.id === view.you)!;
  const player = view.game?.players.find((p) => p.id === view.you);
  const deck = DECKS.find((d) => d.id === view.deckId);
  if (!player) return null;
  if (me.ready) return <WaitingFor view={view} what="其他玩家暗選首發" />;

  const submit = () => {
    if (pick === null) return;
    socket.emit('submitLead', pick, (r) => {
      if (!r.ok && r.error) onError(r.error);
    });
  };

  return (
    <div className="lead">
      <div className="step-head">
        <h2>暗選首隻出戰異獸</h2>
        <p className="muted">所有人選好後同時揭曉，登場時啟動場地與道具效果</p>
      </div>
      {deck && <div className="strategy-note"><b>{deck.name}</b> · {deck.plan}</div>}
      <div className="lead-row">
        {player.beasts.map((b, i) => (
          <div key={b.uid} className="grid-cell">
            <BeastCard
              cardId={b.cardId}
              inst={b}
              game={view.game!}
              size="md"
              anim="deal"
              delay={i * 120}
              selected={pick === i}
              badge={deck && i === 0 ? '推薦首發' : undefined}
              onClick={() => setPick(i)}
            />
            <button className="link small" onClick={() => setDetail(i)}>
              詳情
            </button>
          </div>
        ))}
      </div>
      <div className="bottom-bar">
        <button className="btn primary wide big" disabled={pick === null} onClick={submit}>
          {pick === null ? '選擇一隻異獸' : `派出 ${getBeast(player.beasts[pick].cardId).name}`}
        </button>
      </div>
      {detail !== null && (
        <CardDetail
          cardId={player.beasts[detail].cardId}
          inst={player.beasts[detail]}
          game={view.game!}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
}
