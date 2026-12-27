import { useMatch } from '../context/MatchContext.jsx';
import LeaderboardTable from '../components/LeaderboardTable.jsx';
import { LoadingState } from '../components/States.jsx';

export default function LeaderboardPage() {
  const { match, leaderboard, loading, lastSettledEvent, refreshLeaderboard } = useMatch();

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Leaderboard</h1>
          <p className="page-subtitle">
            Live prediction rankings for {match?.title || 'the active match'}.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void refreshLeaderboard()}>
          Refresh
        </button>
      </div>

      {lastSettledEvent && (
        <div className="alert alert-info">
          Over {lastSettledEvent.over} (Innings {lastSettledEvent.innings}) settled with{' '}
          <strong className="mono">{lastSettledEvent.actualRuns}</strong> runs — standings updated live.
        </div>
      )}

      {loading ? <LoadingState message="Loading standings..." /> : <LeaderboardTable entries={leaderboard} />}
    </div>
  );
}
