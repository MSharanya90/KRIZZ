import BallBadge from './BallBadge.jsx';
import { formatOverBall } from '../utils/format.js';
import { EmptyState } from './States.jsx';

export default function CommentaryFeed({ balls = [], maxItems = 40, embedded = false }) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq).slice(0, maxItems);

  const content = (
    <>
      <div className="panel-header">
        <h2 className="panel-title">Ball-by-Ball Commentary</h2>
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {balls.length} deliveries
        </span>
      </div>

      {ordered.length === 0 ? (
        <EmptyState
          title="No deliveries bowled yet"
          message="Commentary will appear here in real time as soon as the first ball is bowled."
        />
      ) : (
        <ul className="commentary-list">
          {ordered.map((ball) => (
            <li key={`${ball.matchId}-${ball.seq}`} className="commentary-item">
              <span className="comm-over">{formatOverBall(ball)}</span>
              <BallBadge ball={ball} />
              <div>
                <p className="comm-text">{ball.commentary}</p>
                <div className="comm-sub">
                  <span>
                    {ball.bowler} to {ball.batter}
                  </span>
                  <span className="mono">Inn {ball.innings}</span>
                  <span className="mono">#{ball.seq}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  if (embedded) {
    return <div aria-label="Ball-by-ball commentary">{content}</div>;
  }

  return (
    <section className="panel" aria-label="Ball-by-ball commentary">
      {content}
    </section>
  );
}
