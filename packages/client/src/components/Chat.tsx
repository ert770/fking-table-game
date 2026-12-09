import { useEffect, useRef, useState } from 'react';
import type { RoomView } from '@shanhai/shared';
import { socket } from '../socket';

export default function Chat({ view }: { view: RoomView }) {
  const [text, setText] = useState('');
  const [channel, setChannel] = useState<'all' | 'team'>(view.mode === '2v2' ? 'team' : 'all');
  const listRef = useRef<HTMLDivElement>(null);
  const nameOf = (id: string) => view.seats.find((s) => s.id === id)?.name ?? '?';

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [view.chat.length]);

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    socket.emit('chat', { text, channel });
    setText('');
  };

  return (
    <aside className="chat">
      <div className="chat-title">{view.mode === '2v2' ? '聊天（可和隊友協調招式與目標）' : '聊天'}</div>
      <div className="chat-list" ref={listRef}>
        {view.chat.map((m, i) => (
          <div key={i} className={`chat-msg ${m.channel}`}>
            {m.channel === 'team' && <span className="chat-chan">[隊伍]</span>}
            <b>{nameOf(m.from)}</b>：{m.text}
          </div>
        ))}
      </div>
      <form onSubmit={send} className="chat-form">
        {view.mode === '2v2' && (
          <select value={channel} onChange={(e) => setChannel(e.target.value as 'all' | 'team')}>
            <option value="team">隊伍</option>
            <option value="all">全體</option>
          </select>
        )}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="輸入訊息…" maxLength={200} />
        <button type="submit">送出</button>
      </form>
    </aside>
  );
}
