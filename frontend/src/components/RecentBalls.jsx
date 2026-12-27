import BallBadge from './BallBadge.jsx';

export default function RecentBalls({ balls = [], label = 'Last 6 balls' }) {
  return (
    <div className="recent-balls-bar">
      <span className="recent-balls-label">{label}</span>
      <div className="ball-strip" aria-label="Recent deliveries">
        {balls.length === 0 ? (
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Waiting for first delivery</span>
        ) : (
          balls.map((ball) => <BallBadge key={`${ball.seq}-${ball.over}-${ball.ball}`} ball={ball} />)
        )}
      </div>
    </div>
  );
}
