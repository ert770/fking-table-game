import { describeLog, getBeast, getItem, type RoomView } from '@shanhai/shared';
import { socket } from '../socket';
import { BeastCardFull, ItemCardView } from '../components/BeastCard';

export function WaitingFor({ view, what }: { view: RoomView; what: string }) {
  const pending = view.seats.filter((s) => !s.ready).map((s) => s.name);
  return (
    <div className="panel center waiting">
      <div className="spinner" />
      <div>已送出，等待{what}…</div>
      {pending.length > 0 && <div className="muted">尚未完成：{pending.join('、')}</div>}
    </div>
  );
}

export default function Lead({ view, onError }: { view: RoomView; onError: (m: string) => void }) {
  const me = view.seats.find((s) => s.id === view.you)!;
  const player = view.game?.players.find((p) => p.id === view.you);
  if (!player) return null;

  const pick = (idx: number) =>
    socket.emit('submitLead', idx, (r) => {
      if (!r.ok && r.error) onError(r.error);
    });

  return (
    <div className="lead">
      {view.lastLog.length > 0 && (
        <div className="panel log-mini">
          {view.lastLog.map((e, i) => (
            <div key={i}>{describeLog(e)}</div>
          ))}
        </div>
      )}
      {me.ready ? (
        <WaitingFor view={view} what="其他玩家暗選首發" />
      ) : (
        <div className="phase-title">
          <h2>暗選首隻出戰異獸</h2>
          <div className="muted">所有人選好後同時揭曉，登場時會啟動牠的場地效果與道具效果。</div>
        </div>
      )}
      <div className="card-grid">
        {player.beasts.map((b, i) => (
          <div key={b.uid} className="lead-col">
            <BeastCardFull card={getBeast(b.cardId)} />
            {b.itemId && <ItemCardView item={getItem(b.itemId)} badge="裝備" />}
            {!me.ready && (
              <button className="primary" onClick={() => pick(i)}>
                派出 {getBeast(b.cardId).name}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
