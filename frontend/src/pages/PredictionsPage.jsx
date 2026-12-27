import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatch } from '../context/MatchContext.jsx';
import PredictionCard from '../components/PredictionCard.jsx';
import Scoreboard from '../components/Scoreboard.jsx';
import { EmptyState } from '../components/States.jsx';

export default function PredictionsPage() {
  const { isAuthenticated } = useAuth();
  const { match, matchId, lastSettledEvent } = useMatch();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchHistory = useCallback(async () => {
    if (!isAuthenticated) {
      setHistory([]);
      return;
    }
    setLoading(true);
    try {
      const data = await apiClient.getPredictions(matchId);
      setHistory(data.predictions || []);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, matchId]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory, lastSettledEvent]);

  const totalPoints = history.reduce((sum, p) => sum + (p.points || 0), 0);
  const exactHits = history.filter((p) => p.points === 10).length;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Over Predictions</h1>
          <p className="page-subtitle">
            Predict total runs scored in the upcoming over before the first delivery is bowled.
          </p>
        </div>
        {isAuthenticated && (
          <div style={{ display: 'flex', gap: 10 }}>
            <span className="badge badge-accent mono">{totalPoints} pts</span>
            <span className="badge mono">{exactHits} exact</span>
          </div>
        )}
      </div>

      {match && <Scoreboard match={match} compact />}

      <div className="match-layout">
        <section className="panel" aria-label="Prediction history">
          <div className="panel-header">
            <h2 className="panel-title">Your Prediction History</h2>
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {history.length} total
            </span>
          </div>

          {!isAuthenticated ? (
            <EmptyState
              title="Sign in to track your predictions"
              message="Your picks, results, and points appear here once you create an account."
            />
          ) : loading && history.length === 0 ? (
            <div className="state-box">Loading history...</div>
          ) : history.length === 0 ? (
            <EmptyState
              title="No predictions yet"
              message="Choose 0–5, 6–10, or 11+ runs for the next over to get on the board."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Innings</th>
                    <th>Over</th>
                    <th>Pick</th>
                    <th className="num">Actual</th>
                    <th>Status</th>
                    <th className="num">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((pred) => (
                    <tr key={pred.id}>
                      <td className="mono">Inn {pred.innings}</td>
                      <td className="mono">Ov {pred.over}</td>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {pred.bucket}
                      </td>
                      <td className="num">{pred.actualRuns ?? '—'}</td>
                      <td>
                        <span
                          className={`badge ${
                            pred.status === 'SETTLED'
                              ? pred.points === 10
                                ? 'badge-accent'
                                : pred.points === 3
                                  ? 'badge-warn'
                                  : ''
                              : ''
                          }`}
                        >
                          {pred.status === 'SETTLED'
                            ? pred.points === 10
                              ? 'Exact'
                              : pred.points === 3
                                ? 'Adjacent'
                                : 'Missed'
                            : 'Pending'}
                        </span>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {pred.points ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="stack">
          <PredictionCard onSubmitted={() => void fetchHistory()} />

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Scoring Rules</h2>
            </div>
            <div className="panel-body" style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
              <ul className="stack" style={{ gap: 8 }}>
                <li>One prediction allowed per innings and over.</li>
                <li>Predictions lock the moment the first ball of the over starts.</li>
                <li>
                  Exact bucket match: <strong style={{ color: '#86efac' }}>10 points</strong>.
                </li>
                <li>
                  Adjacent bucket (e.g. picked 6–10, actual 0–5):{' '}
                  <strong style={{ color: '#fcd34d' }}>3 points</strong>.
                </li>
                <li>Two buckets away: 0 points.</li>
              </ul>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
