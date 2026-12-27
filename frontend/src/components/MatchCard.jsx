import { Link } from 'react-router-dom';
import { formatDateTime } from '../utils/format.js';

export default function MatchCard({ match }) {
  const inn1 = match.innings?.[0];
  const inn2 = match.innings?.[1];
  const isLive = match.status === 'LIVE';
  const isBreak = match.status === 'INNINGS_BREAK';

  return (
    <Link to={isLive || isBreak ? `/match/${match.id}` : `/match/${match.id}`} className="match-card">
      <div className="match-card-top">
        <span>{match.series}</span>
        {isLive ? (
          <span className="badge badge-live">Live</span>
        ) : isBreak ? (
          <span className="badge badge-warn">Break</span>
        ) : (
          <span className="badge">{match.format}</span>
        )}
      </div>

      <div>
        <div className="match-card-team">
          <div className="match-card-team-left">
            <span className="team-chip" style={{ width: 30, height: 30 }}>
              {match.teamAShort}
            </span>
            <span>{match.teamA}</span>
          </div>
          <span className="match-card-score">
            {inn1 && (inn1.legalBalls > 0 || inn1.runs > 0)
              ? `${inn1.runs}/${inn1.wickets} (${inn1.overs})`
              : '—'}
          </span>
        </div>

        <div className="match-card-team">
          <div className="match-card-team-left">
            <span className="team-chip" style={{ width: 30, height: 30 }}>
              {match.teamBShort}
            </span>
            <span>{match.teamB}</span>
          </div>
          <span className="match-card-score">
            {inn2 && (inn2.legalBalls > 0 || inn2.runs > 0)
              ? `${inn2.runs}/${inn2.wickets} (${inn2.overs})`
              : '—'}
          </span>
        </div>
      </div>

      <div className="match-card-status">
        <span>{match.statusText || formatDateTime(match.startTime)}</span>
        <span style={{ color: 'var(--accent)', fontWeight: 500, fontSize: 12 }}>
          {isLive || isBreak ? 'Open →' : 'View →'}
        </span>
      </div>
    </Link>
  );
}
