import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatch } from '../context/MatchContext.jsx';
import { formatDateTime } from '../utils/format.js';

export default function ProfilePage() {
  const { user, isAuthenticated, logout } = useAuth();
  const { matchId, leaderboard, lastSettledEvent } = useMatch();
  const [predictions, setPredictions] = useState([]);

  useEffect(() => {
    if (!isAuthenticated) return;
    apiClient
      .getPredictions(matchId)
      .then((data) => setPredictions(data.predictions || []))
      .catch(() => {});
  }, [isAuthenticated, matchId, lastSettledEvent]);

  if (!isAuthenticated) {
    return (
      <div className="auth-wrap">
        <div className="auth-card" style={{ textAlign: 'center' }}>
          <h1 className="page-title">Fan Profile</h1>
          <p className="page-subtitle" style={{ marginTop: 8, marginBottom: 18 }}>
            Sign in or create an account to save predictions, join the Fan Zone chat, and climb the leaderboard.
          </p>
          <Link to="/auth" className="btn btn-primary">
            Sign in / Create account
          </Link>
        </div>
      </div>
    );
  }

  const standing = leaderboard.find((e) => e.userId === user.id);
  const totalPoints = standing?.totalPoints ?? predictions.reduce((s, p) => s + (p.points || 0), 0);
  const correct = standing?.correctPredictions ?? predictions.filter((p) => p.points === 10).length;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{user.name}</h1>
          <p className="page-subtitle">
            {user.email} · <span className="badge">{user.role}</span>
          </p>
        </div>
        <button type="button" className="btn btn-danger btn-sm" onClick={logout}>
          Sign out
        </button>
      </div>

      <div className="profile-meta">
        <div className="panel">
          <div className="panel-body">
            <div className="stat-label">Total Points</div>
            <div className="stat-value" style={{ fontSize: 28, color: '#86efac' }}>
              {totalPoints}
            </div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body">
            <div className="stat-label">Current Rank</div>
            <div className="stat-value" style={{ fontSize: 28 }}>
              {standing ? `#${standing.rank}` : '—'}
            </div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body">
            <div className="stat-label">Exact Predictions</div>
            <div className="stat-value" style={{ fontSize: 28 }}>
              {correct}
            </div>
          </div>
        </div>
      </div>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Account Details</h2>
        </div>
        <div className="panel-body" style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
          <div className="stack" style={{ gap: 8 }}>
            <div>
              Member name: <strong style={{ color: 'var(--text-primary)' }}>{user.name}</strong>
            </div>
            <div>
              Email: <strong style={{ color: 'var(--text-primary)' }}>{user.email}</strong>
            </div>
            <div>
              Role: <strong style={{ color: 'var(--text-primary)' }}>{user.role}</strong>
            </div>
            {user.createdAt && (
              <div>
                Joined:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{formatDateTime(user.createdAt)}</strong>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
