import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, extractErrorMessage } from '../services/api.js';
import { useMatch } from '../context/MatchContext.jsx';
import Scoreboard from '../components/Scoreboard.jsx';
import MatchCard from '../components/MatchCard.jsx';
import { LoadingState, ErrorState } from '../components/States.jsx';

export default function HomePage() {
  const { match: liveMatch, loading: liveLoading, error: liveError, reloadMatch } = useMatch();
  const [matches, setMatches] = useState([]);
  const [matchesError, setMatchesError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .getMatches()
      .then((data) => {
        if (!cancelled) setMatches(data.matches || []);
      })
      .catch((err) => {
        if (!cancelled) setMatchesError(extractErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const upcomingMatches = matches.filter((m) => m.id !== 'demo');

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Match Centre</h1>
          <p className="page-subtitle">Follow live ball-by-ball action, predict upcoming overs, and track fan standings.</p>
        </div>
        <Link to="/match/demo" className="btn btn-primary btn-sm">
          Open Live Match
        </Link>
      </div>

      {liveLoading ? (
        <LoadingState message="Connecting to live match..." />
      ) : liveError ? (
        <ErrorState message={liveError} onRetry={reloadMatch} />
      ) : (
        <Scoreboard match={liveMatch} compact />
      )}

      <div className="quick-links">
        <Link to="/match/demo" className="quick-link-card">
          <span className="quick-link-title">Live Commentary →</span>
          <span className="quick-link-desc">Ball-by-ball updates, batting & bowling cards, and Ask the Match.</span>
        </Link>
        <Link to="/predictions" className="quick-link-card">
          <span className="quick-link-title">Over Predictions →</span>
          <span className="quick-link-desc">Pick 0–5, 6–10, or 11+ runs for the next over and earn up to 10 points.</span>
        </Link>
        <Link to="/leaderboard" className="quick-link-card">
          <span className="quick-link-title">Live Leaderboard →</span>
          <span className="quick-link-desc">See top predictors update automatically as each over finishes.</span>
        </Link>
      </div>

      <section>
        <h2 className="section-heading">Upcoming Fixtures</h2>
        {matchesError ? (
          <ErrorState title="Could not load fixtures" message={matchesError} />
        ) : upcomingMatches.length === 0 ? (
          <div className="panel">
            <div className="state-box">
              <strong>Demo match active</strong>
              <span>The continuous demo T20 fixture is live right now in the match centre.</span>
            </div>
          </div>
        ) : (
          <div className="grid-2">
            {upcomingMatches.map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
