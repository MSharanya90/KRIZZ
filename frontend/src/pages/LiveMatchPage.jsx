import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { apiClient, extractErrorMessage } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatch } from '../context/MatchContext.jsx';
import Scoreboard from '../components/Scoreboard.jsx';
import CommentaryFeed from '../components/CommentaryFeed.jsx';
import AskMatchPanel from '../components/AskMatchPanel.jsx';
import PredictionCard from '../components/PredictionCard.jsx';
import { LoadingState, ErrorState } from '../components/States.jsx';

export default function LiveMatchPage() {
  const { id = 'demo' } = useParams();
  const { user } = useAuth();
  const liveCtx = useMatch();

  const isPrimaryLive = id === liveCtx.matchId;
  const [otherDetail, setOtherDetail] = useState(null);
  const [otherError, setOtherError] = useState(null);
  const [otherLoading, setOtherLoading] = useState(!isPrimaryLive);
  const [activeTab, setActiveTab] = useState('commentary');
  const [simNotice, setSimNotice] = useState(null);
  const [simBusy, setSimBusy] = useState(false);

  useEffect(() => {
    if (isPrimaryLive) return;
    let cancelled = false;
    setOtherLoading(true);
    setOtherError(null);
    apiClient
      .getMatch(id)
      .then((data) => {
        if (!cancelled) setOtherDetail(data);
      })
      .catch((err) => {
        if (!cancelled) setOtherError(extractErrorMessage(err, 'Match not found.'));
      })
      .finally(() => {
        if (!cancelled) setOtherLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, isPrimaryLive]);

  const match = isPrimaryLive ? liveCtx.match : otherDetail?.match;
  const balls = isPrimaryLive ? liveCtx.balls : otherDetail?.balls || [];
  const loading = isPrimaryLive ? liveCtx.loading : otherLoading;
  const error = isPrimaryLive ? liveCtx.error : otherError;

  async function runAdminSim(payload) {
    setSimBusy(true);
    setSimNotice(null);
    try {
      const res = await apiClient.simulate(id, payload);
      if (payload.action === 'reset') {
        setSimNotice('Match reset to 0/0. Simulator ready.');
      } else if (payload.action === 'stop') {
        setSimNotice('Simulator paused.');
      } else if (payload.action === 'start') {
        setSimNotice(`Simulator running every ${res.status?.intervalMs || 3000}ms.`);
      } else if (res.ball) {
        setSimNotice(`Bowled seq #${res.ball.seq}: ${res.ball.commentary}`);
      }
    } catch (err) {
      setSimNotice(extractErrorMessage(err, 'Admin action failed.'));
    } finally {
      setSimBusy(false);
    }
  }

  if (loading) return <LoadingState message="Loading live match centre..." />;
  if (error) return <ErrorState message={error} onRetry={isPrimaryLive ? liveCtx.reloadMatch : undefined} />;
  if (!match) return <ErrorState message="Match details are unavailable." />;

  const activeInnings = match.activeInnings;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{match.title}</h1>
          <p className="page-subtitle">
            {match.series} · {match.venue}
          </p>
        </div>
      </div>

      {user?.role === 'ADMIN' && id === 'demo' && (
        <div className="admin-bar" role="region" aria-label="Admin simulator controls">
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            Admin Simulator Controls
          </span>
          <div className="admin-actions">
            <button
              type="button"
              className="btn btn-sm"
              disabled={simBusy}
              onClick={() => void runAdminSim({ action: 'step' })}
            >
              Bowl Next Ball
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={simBusy}
              onClick={() => void runAdminSim({ action: 'step', outcome: { runs: 4, extras: 0, extraType: null, wicket: false } })}
            >
              Force 4
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={simBusy}
              onClick={() => void runAdminSim({ action: 'step', outcome: { runs: 0, extras: 0, extraType: null, wicket: true, wicketType: 'bowled' } })}
            >
              Force Wicket
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={simBusy}
              onClick={() => void runAdminSim({ action: 'start' })}
            >
              Start
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={simBusy}
              onClick={() => void runAdminSim({ action: 'stop' })}
            >
              Pause
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={simBusy}
              onClick={() => void runAdminSim({ action: 'reset' })}
            >
              Reset
            </button>
          </div>
          {simNotice && (
            <div style={{ width: '100%', fontSize: 12, color: 'var(--text-secondary)' }}>{simNotice}</div>
          )}
        </div>
      )}

      <Scoreboard match={match} />

      <div className="match-layout">
        <div className="stack">
          <div className="panel">
            <div className="tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'commentary'}
                className={`tab-btn${activeTab === 'commentary' ? ' active' : ''}`}
                onClick={() => setActiveTab('commentary')}
              >
                Commentary
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'scorecard'}
                className={`tab-btn${activeTab === 'scorecard' ? ' active' : ''}`}
                onClick={() => setActiveTab('scorecard')}
              >
                Scorecard
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'overs'}
                className={`tab-btn${activeTab === 'overs' ? ' active' : ''}`}
                onClick={() => setActiveTab('overs')}
              >
                Recent Overs
              </button>
            </div>

            {activeTab === 'commentary' && (
              <CommentaryFeed balls={balls} maxItems={50} embedded />
            )}

            {activeTab === 'scorecard' && activeInnings && (
              <div className="panel-body stack">
                <div>
                  <h3 className="section-heading">
                    {activeInnings.team} Batting ({activeInnings.runs}/{activeInnings.wickets})
                  </h3>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Batter</th>
                          <th>Status</th>
                          <th className="num">R</th>
                          <th className="num">B</th>
                          <th className="num">4s</th>
                          <th className="num">6s</th>
                          <th className="num">SR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeInnings.battingCard || []).map((b) => (
                          <tr key={b.name}>
                            <td style={{ fontWeight: b.onStrike ? 600 : 400 }}>
                              {b.name}
                              {b.onStrike ? ' *' : ''}
                            </td>
                            <td style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                              {b.dismissalText}
                            </td>
                            <td className="num" style={{ fontWeight: 600 }}>
                              {b.runs}
                            </td>
                            <td className="num">{b.balls}</td>
                            <td className="num">{b.fours}</td>
                            <td className="num">{b.sixes}</td>
                            <td className="num">{Number(b.strikeRate || 0).toFixed(1)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h3 className="section-heading">{activeInnings.bowlingTeam} Bowling</h3>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Bowler</th>
                          <th className="num">O</th>
                          <th className="num">R</th>
                          <th className="num">W</th>
                          <th className="num">WD</th>
                          <th className="num">NB</th>
                          <th className="num">ECON</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeInnings.bowlingCard || []).map((bw) => (
                          <tr key={bw.name}>
                            <td>{bw.name}</td>
                            <td className="num">{bw.overs}</td>
                            <td className="num">{bw.runs}</td>
                            <td className="num" style={{ fontWeight: 600 }}>
                              {bw.wickets}
                            </td>
                            <td className="num">{bw.wides}</td>
                            <td className="num">{bw.noBalls}</td>
                            <td className="num">{Number(bw.economy || 0).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'overs' && (
              <div className="panel-body">
                {(match.recentOvers || []).length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
                    No overs recorded in this innings yet.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Over</th>
                          <th>Bowler</th>
                          <th className="num">Runs</th>
                          <th className="num">Wkts</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {match.recentOvers.map((ov) => (
                          <tr key={ov.over}>
                            <td className="mono">Ov {ov.over}</td>
                            <td>{ov.bowler}</td>
                            <td className="num">{ov.runs}</td>
                            <td className="num">{ov.wickets}</td>
                            <td>
                              <span className={`badge${ov.complete ? ' badge-accent' : ''}`}>
                                {ov.complete ? 'Complete' : 'In progress'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <aside className="stack">
          <AskMatchPanel matchId={id} />
          {isPrimaryLive && <PredictionCard compact />}
        </aside>
      </div>
    </div>
  );
}
