import { useAuth } from '../context/AuthContext.jsx';
import { EmptyState } from './States.jsx';

export default function LeaderboardTable({ entries = [] }) {
  const { user } = useAuth();

  return (
    <section className="panel" aria-label="Leaderboard standings">
      <div className="panel-header">
        <h2 className="panel-title">Standings</h2>
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {entries.length} {entries.length === 1 ? 'player' : 'players'}
        </span>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          title="No settled predictions yet"
          message="Standings update live as soon as fans make predictions and an over finishes."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Player</th>
                <th className="num">Correct</th>
                <th className="num">Adjacent</th>
                <th className="num">Played</th>
                <th className="num">Points</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const isYou = user && entry.userId === user.id;
                return (
                  <tr key={entry.userId} className={isYou ? 'is-you' : undefined}>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      #{entry.rank}
                    </td>
                    <td>
                      {entry.name}{' '}
                      {isYou && (
                        <span className="badge badge-accent" style={{ marginLeft: 6 }}>
                          You
                        </span>
                      )}
                    </td>
                    <td className="num">{entry.correctPredictions}</td>
                    <td className="num">{entry.adjacentPredictions}</td>
                    <td className="num">{entry.totalPredictions}</td>
                    <td className="num" style={{ fontWeight: 700, color: '#86efac' }}>
                      {entry.totalPoints}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
