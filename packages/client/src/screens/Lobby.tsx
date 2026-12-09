import type { RoomView, TeamId } from '@shanhai/shared';
import { socket } from '../socket';

export const TEAM_NAME = ['甲隊', '乙隊'];

export default function Lobby({ view, onError }: { view: RoomView; onError: (m: string) => void }) {
  const me = view.seats.find((s) => s.id === view.you)!;
  const capacity = view.mode === '1v1' ? 2 : 4;
  const link = `${location.origin}/?room=${view.code}`;

  const start = () =>
    socket.emit('startGame', (r) => {
      if (!r.ok && r.error) onError(r.error);
    });

  return (
    <div className="lobby">
      <div className="panel center">
        <div>把房間代碼告訴朋友</div>
        <div className="big-code">{view.code}</div>
        <button className="ghost" onClick={() => navigator.clipboard?.writeText(link)}>
          複製邀請連結
        </button>
      </div>

      <div className="teams">
        {([0, 1] as TeamId[]).map((t) => (
          <div key={t} className={`panel team team-${t}`}>
            <h2>{view.mode === '1v1' ? `座位 ${t + 1}` : TEAM_NAME[t]}</h2>
            {view.seats
              .filter((s) => s.team === t)
              .map((s) => (
                <div key={s.id} className="seat">
                  {s.isHost && '👑 '}
                  {s.name}
                  {s.id === view.you && '（你）'}
                  {!s.connected && <span className="muted">（離線）</span>}
                </div>
              ))}
            {view.mode === '2v2' && me.team !== t && (
              <button className="ghost" onClick={() => socket.emit('setTeam', t)}>
                換到這隊
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="panel center">
        <div>
          玩家 {view.seats.length} / {capacity}
          {view.tutorial && ' · 含新手示範回合'}
        </div>
        {me.isHost ? (
          <button className="primary" disabled={view.seats.length !== capacity} onClick={start}>
            開始遊戲
          </button>
        ) : (
          <div className="muted">等待房主開始…</div>
        )}
      </div>
    </div>
  );
}
