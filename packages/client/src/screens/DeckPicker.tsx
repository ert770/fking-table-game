import { useEffect, useState } from 'react';
import { DECKS, STRATEGIES, getBeast, getItem, type Deck, type Strategy } from '@shanhai/shared';
import { CardArt, CardDetail, ElementSeal, describeAssist } from '../components/Card';
import { socket } from '../socket';
import './deck-picker.css';

const filters = Object.keys(STRATEGIES) as Strategy[];

export default function DeckPicker({
  onCustom,
  onError,
}: {
  onCustom: () => void;
  onError: (msg: string) => void;
}) {
  const [filter, setFilter] = useState<Strategy | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!deck) return;
    const close = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || sending) return;
      if (detail !== null) setDetail(null);
      else setDeck(null);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [deck, detail, sending]);

  const choose = (deckId: string) => {
    setSending(true);
    socket.emit('submitDraft', { deckId }, (r) => {
      setSending(false);
      if (!r.ok) onError(r.error ?? '無法選擇牌組');
    });
  };

  return (
    <div className="deck-picker">
      <header className="step-head">
        <h2>選擇出戰牌組</h2>
        <p className="muted">點開查看打法與助戰搭配。首發可在下一步調整。</p>
      </header>
      <div className="deck-filters">
        <button aria-pressed={!filter} onClick={() => setFilter(null)}>
          全部 {DECKS.length}
        </button>
        {filters.map((key) => (
          <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {STRATEGIES[key].name}
          </button>
        ))}
        <button className="link" onClick={onCustom}>
          自由組隊 ›
        </button>
      </div>
      <div className="deck-grid">
        {DECKS.map((d, index) =>
          filter && filter !== d.strategy ? null : (
            <button
              key={d.id}
              className={`deck-tile school-${d.strategy}`}
              onClick={() => setDeck(d)}
            >
              <span className="deck-title">
                <small>{String(index + 1).padStart(2, '0')}</small>
                <b>{d.name}</b>
                <span>{d.style}</span>
              </span>
              <span className="deck-lineup">
                {d.members.map(([id, item], i) => (
                  <span key={id}>
                    <span className="deck-art">
                      <CardArt id={id} kind="beasts" glyph={getBeast(id).name[0]} />
                      {i === 0 && <small>推薦首發</small>}
                    </span>
                    <strong>{getBeast(id).name}</strong>
                    <small>{getItem(item).name}</small>
                  </span>
                ))}
              </span>
              <span className="deck-foot">
                {STRATEGIES[d.strategy].name}
                <span>查看搭配 ›</span>
              </span>
            </button>
          ),
        )}
      </div>
      {deck && (
        <div className="overlay" onClick={() => !sending && setDeck(null)}>
          <div
            className="modal deck-preview"
            role="dialog"
            aria-modal="true"
            aria-label={deck.name}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="icon-btn close"
              aria-label="關閉牌組"
              onClick={() => setDeck(null)}
              disabled={sending}
            >
              ✕
            </button>
            <span className="muted">
              {STRATEGIES[deck.strategy].name} · {deck.style}
            </span>
            <h2>{deck.name}</h2>
            <p className="strategy-note">{deck.plan}</p>
            {deck.members.map(([id, itemId], i) => {
              const card = getBeast(id);
              const item = getItem(itemId);
              return (
                <button key={id} className="deck-pair" onClick={() => setDetail(i)}>
                  <span className="deck-art">
                    <CardArt id={id} kind="beasts" glyph={card.name[0]} />
                  </span>
                  <span>
                    <strong>
                      <ElementSeal el={card.element} size="sm" /> {card.name}{' '}
                      {i === 0 && <em>推薦首發</em>}
                    </strong>
                    <span>
                      {item.name} · {item.desc}
                    </span>
                    <span>助戰 · {describeAssist(itemId)}</span>
                  </span>
                  <small>招式 ›</small>
                </button>
              );
            })}
            <div className="row">
              <button className="btn" disabled={sending} onClick={() => setDeck(null)}>
                返回
              </button>
              <button
                className="btn primary grow"
                disabled={sending}
                onClick={() => choose(deck.id)}
              >
                {sending ? '送出中…' : '確認牌組'}
              </button>
            </div>
          </div>
        </div>
      )}
      {deck && detail !== null && (
        <CardDetail
          cardId={deck.members[detail][0]}
          itemId={deck.members[detail][1]}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
}
