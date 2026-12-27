import { useState } from 'react';
import { apiClient, extractErrorMessage } from '../services/api.js';

const SAMPLE_QUESTIONS = [
  'Who is the top scorer?',
  'How many wickets have fallen?',
  'What is the current run rate?',
  'Who is currently bowling?',
  'How many runs were scored in the previous over?',
];

export default function AskMatchPanel({ matchId = 'demo' }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function submitQuestion(text) {
    const trimmed = (text ?? question).trim();
    if (!trimmed) return;
    setQuestion(trimmed);
    setError(null);
    setLoading(true);
    try {
      const data = await apiClient.askMatch(matchId, trimmed);
      setAnswer({ question: trimmed, text: data.answer });
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not answer that question right now.'));
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    void submitQuestion(question);
  }

  return (
    <section className="panel" aria-label="Ask the Match">
      <div className="panel-header">
        <h2 className="panel-title">Ask the Match</h2>
        <span className="badge">Live Data</span>
      </div>
      <div className="panel-body">
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
          Answers are generated strictly from stored ball-by-ball statistics.
        </p>

        <div className="ask-samples">
          {SAMPLE_QUESTIONS.map((sample) => (
            <button
              key={sample}
              type="button"
              className="sample-chip"
              onClick={() => void submitQuestion(sample)}
              disabled={loading}
            >
              {sample}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="ask-form">
          <label htmlFor="ask-match-input" className="sr-only">
            Ask a question about this match
          </label>
          <input
            id="ask-match-input"
            className="input"
            type="text"
            placeholder="Ask about score, run rate, bowler..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={300}
            disabled={loading}
          />
          <button type="submit" className="btn btn-primary" disabled={loading || question.trim().length < 2}>
            {loading ? 'Checking...' : 'Ask'}
          </button>
        </form>

        {error && (
          <div className="alert alert-error" style={{ marginTop: 10 }} role="alert">
            {error}
          </div>
        )}

        {answer && !error && (
          <div className="ask-answer" aria-live="polite">
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>
              Q: {answer.question}
            </div>
            <div>{answer.text}</div>
          </div>
        )}
      </div>
    </section>
  );
}
