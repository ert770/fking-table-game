import type { RoomView, TeamId } from '@shanhai/shared';
import { socket } from '../socket';

export const TEAM_NAME = ['甲隊', '乙隊'];

export default function Lobby({ view, onError }: { view: RoomView; onError: (m: string) => void }) {
  const me = view.seats.find((s) => s.id === view.you)!;
  const capacity = view.mode === '1v1' ? 2 : 4;
  const perTeam = capacity / 2;
  const link = `${location.origin}/?room=${view.code}`;

  const start = () =>
    socket.emit('startGame', (r) => {
      if (!r.ok && r.error) onError(r.error);
    });

  const copy = () => {
    navigator.clipboard?.writeText(link);
    onError('已複製邀請連結');
  };

  const copyCode = () => {
    navigator.clipboard?.writeText(view.code);
    onError(`已複製房間號碼：${view.code}`);
  };

  return (
    <div className="lobby">
      <div className="room-code-card">
        <div className="muted">房間代碼</div>
        <button type="button" className="big-code" onClick={copyCode} title="點擊複製房間號碼">
          {view.code}
        </button>
        <div className="muted small code-hint">點擊房間號碼即可複製</div>
        <button className="btn small" onClick={copy}>
          複製邀請連結
        </button>
      </div>

      <div className="teams">
        {([0, 1] as TeamId[]).map((t) => {
          const seats = view.seats.filter((s) => s.team === t);
          return (
            <div key={t} className={`team-box team-${t}`}>
              <div className="team-title">{view.mode === '1v1' ? (t === 0 ? '先手座' : '後手座') : TEAM_NAME[t]}</div>
              {Array.from({ length: perTeam }, (_, i) => {
                const s = seats[i];
                return (
                  <div key={i} className={`seat-slot ${s ? 'filled' : ''}`}>
                    {s ? (
                      <>
                        <span className="avatar">{s.name[0]}</span>
                        <span>
                          {s.name}
                          {s.id === view.you && <small>（你）</small>}
                        </span>
                        {s.isHost && <span className="host">房主</span>}
                        {!s.connected && <small className="muted">離線</small>}
                      </>
                    ) : (
                      <span className="muted">等待加入…</span>
                    )}
                  </div>
                );
              })}
              {view.mode === '2v2' && me.team !== t && seats.length < perTeam && (
                <button className="btn small ghost" onClick={() => socket.emit('setTeam', t)}>
                  換到這隊
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="bottom-bar">
        {me.isHost ? (
          <button className="btn primary wide big" disabled={view.seats.length !== capacity} onClick={start}>
            {view.seats.length === capacity ? '開始對戰' : `等待玩家（${view.seats.length}/${capacity}）`}
          </button>
        ) : (
          <div className="waiting-pill">等待房主開始…</div>
        )}
      </div>
    </div>
  );
}
