import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, extractErrorMessage } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatch } from '../context/MatchContext.jsx';

const BUCKETS = [
  { id: '0-5', label: '0–5', hint: 'Low scoring over' },
  { id: '6-10', label: '6–10', hint: 'Steady over' },
  { id: '11+', label: '11+', hint: 'Big over' },
];

export default function PredictionCard({ onSubmitted, compact = false }) {
  const { isAuthenticated } = useAuth();
  const { match, matchId, lastSettledEvent } = useMatch();

  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [myPredictions, setMyPredictions] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const openTarget = match?.openPredictionTarget;

  useEffect(() => {
    if (!isAuthenticated) {
      setMyPredictions([]);
      return;
    }
    let cancelled = false;
    apiClient
      .getPredictions(matchId)
      .then((data) => {
        if (!cancelled) setMyPredictions(data.predictions || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, matchId, lastSettledEvent]);

  const existingForOpen = openTarget
    ? myPredictions.find(
        (p) => p.innings === openTarget.innings && p.over === openTarget.over
      )
    : null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!openTarget) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const data = await apiClient.submitPrediction(matchId, {
        innings: openTarget.innings,
        over: openTarget.over,
        bucket: selectedBucket,
      });
      setMyPredictions((prev) => [data.prediction, ...prev]);
      setFeedback({
        type: 'success',
        text: `Locked in ${selectedBucket} runs for Innings ${openTarget.innings}, Over ${openTarget.over}.`,
      });
      if (onSubmitted) onSubmitted(data.prediction);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: extractErrorMessage(err, 'Could not submit prediction.'),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="panel" aria-label="Over prediction">
      <div className="panel-header">
        <h2 className="panel-title">Predict Next Over</h2>
        {openTarget ? (
          <span className="badge badge-accent mono">
            Inn {openTarget.innings} · Ov {openTarget.over}
          </span>
        ) : (
          <span className="badge">Closed</span>
        )}
      </div>
      <div className="panel-body">
        {!isAuthenticated ? (
          <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            <p style={{ marginBottom: 10 }}>
              Sign in to predict runs for the upcoming over. Score <strong>10 pts</strong> for exact,{' '}
              <strong>3 pts</strong> for adjacent.
            </p>
            <Link to="/auth" className="btn btn-primary btn-sm">
              Sign in to predict
            </Link>
          </div>
        ) : !openTarget ? (
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            No upcoming over is open for prediction right now. Check back when the next innings begins.
          </p>
        ) : existingForOpen ? (
          <div className="alert alert-info">
            You predicted <strong className="mono">{existingForOpen.bucket}</strong> runs for{' '}
            <strong>
              Innings {existingForOpen.innings}, Over {existingForOpen.over}
            </strong>
            . Waiting for the over to complete.
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Total runs in <strong>Innings {openTarget.innings}, Over {openTarget.over}</strong> (closes when the over starts):
            </p>

            <div className="bucket-grid" role="radiogroup" aria-label="Prediction run buckets">
              {BUCKETS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={selectedBucket === b.id}
                  className={`bucket-btn${selectedBucket === b.id ? ' selected' : ''}`}
                  onClick={() => setSelectedBucket(b.id)}
                  disabled={submitting}
                >
                  <span className="bucket-range">{b.label}</span>
                  {!compact && <span className="bucket-hint">{b.hint}</span>}
                </button>
              ))}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={submitting}
            >
              {submitting ? 'Submitting...' : `Lock prediction (${selectedBucket})`}
            </button>
          </form>
        )}

        {feedback && (
          <div
            className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}
            style={{ marginTop: 10 }}
            role={feedback.type === 'error' ? 'alert' : 'status'}
          >
            {feedback.text}
          </div>
        )}

        {!compact && (
          <p style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>
            Scoring: Exact bucket = 10 pts · Adjacent bucket = 3 pts · Miss = 0 pts.
          </p>
        )}
      </div>
    </section>
  );
}
