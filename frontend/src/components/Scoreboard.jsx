import RecentBalls from './RecentBalls.jsx';

export default function Scoreboard({ match, compact = false }) {
  if (!match) return null;

  const active = match.activeInnings || match.innings?.[0];
  const inn1 = match.innings?.[0];
  const inn2 = match.innings?.[1];
  const isSecondInnings = match.currentInnings === 2;

  const battingShort =
    match.battingTeam === match.teamB ? match.teamBShort : match.teamAShort;
  const bowlingShort =
    match.bowlingTeam === match.teamA ? match.teamAShort : match.teamBShort;

  const statusBadgeClass =
    match.status === 'LIVE'
      ? 'badge badge-live'
      : match.status === 'INNINGS_BREAK'
        ? 'badge badge-warn'
        : 'badge';

  const statusBadgeText =
    match.status === 'LIVE'
      ? 'Live'
      : match.status === 'INNINGS_BREAK'
        ? 'Innings Break'
        : match.status === 'COMPLETED'
          ? 'Result'
          : 'Upcoming';

  return (
    <section className="scoreboard" aria-label="Live scoreboard">
      <div className="scoreboard-meta">
        <span>
          {match.series} · {match.venue}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            SEQ #{match.lastSeq || 0}
          </span>
          <span className={statusBadgeClass}>{statusBadgeText}</span>
        </div>
      </div>

      <div className="scoreboard-main">
        <div className="team-score-block">
          <div className="team-line">
            <span className="team-chip batting">{battingShort}</span>
            <div>
              <div className="team-name-lg">{active?.team || match.battingTeam || match.teamA}</div>
              <div className="team-role-tag">
                Batting · vs {match.bowlingTeam || match.teamB} ({bowlingShort})
              </div>
            </div>
          </div>

          <div className="score-row">
            <span className="score-big" data-testid="scoreboard-score">
              {active?.runs ?? 0}/{active?.wickets ?? 0}
            </span>
            <span className="score-overs">
              ({active?.overs ?? '0.0'} / {match.maxOvers} ov)
            </span>
          </div>

          {isSecondInnings && inn1 && (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {inn1.short}:{' '}
              <span className="mono">
                {inn1.runs}/{inn1.wickets} ({inn1.overs})
              </span>
              {match.target ? (
                <>
                  {' '}
                  · Target <span className="mono">{match.target}</span>
                </>
              ) : null}
            </div>
          )}
          {!isSecondInnings && inn2 && inn2.legalBalls > 0 && (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {inn2.short}:{' '}
              <span className="mono">
                {inn2.runs}/{inn2.wickets} ({inn2.overs})
              </span>
            </div>
          )}
        </div>

        <div className="scoreboard-rates">
          <div className="stat-tile">
            <div className="stat-label">Run Rate</div>
            <div className="stat-value">{Number(active?.runRate || 0).toFixed(2)}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">{match.target ? 'Req. Rate' : 'Innings'}</div>
            <div className="stat-value">
              {match.target
                ? active?.requiredRunRate !== null && active?.requiredRunRate !== undefined
                  ? Number(active.requiredRunRate).toFixed(2)
                  : '—'
                : `${match.currentInnings} of 2`}
            </div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Overs</div>
            <div className="stat-value">{active?.overs ?? '0.0'}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Extras</div>
            <div className="stat-value">{active?.extras ?? 0}</div>
          </div>
        </div>
      </div>

      <div className="scoreboard-status-bar">
        <span>{match.statusText || match.toss || 'Match in progress'}</span>
        {match.toss && !compact && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{match.toss}</span>
        )}
      </div>

      {!compact && active && (
        <div className="scoreboard-crease">
          <div>
            <div className="crease-group-title">At the crease</div>
            <div className="crease-row">
              <span className="crease-name">
                <span>{active.striker?.name || '—'}</span>
                <span className="strike-dot" title="On strike">
                  *
                </span>
              </span>
              <span className="crease-figures">
                <strong>{active.striker?.runs ?? 0}</strong> ({active.striker?.balls ?? 0}) · SR{' '}
                {Number(active.striker?.strikeRate || 0).toFixed(1)}
              </span>
            </div>
            <div className="crease-row">
              <span className="crease-name">{active.nonStriker?.name || '—'}</span>
              <span className="crease-figures">
                <strong>{active.nonStriker?.runs ?? 0}</strong> ({active.nonStriker?.balls ?? 0}) · SR{' '}
                {Number(active.nonStriker?.strikeRate || 0).toFixed(1)}
              </span>
            </div>
          </div>

          <div>
            <div className="crease-group-title">Current bowler</div>
            <div className="crease-row">
              <span className="crease-name">{active.currentBowler?.name || '—'}</span>
              <span className="crease-figures">
                <strong>
                  {active.currentBowler?.wickets ?? 0}/{active.currentBowler?.runs ?? 0}
                </strong>{' '}
                ({active.currentBowler?.overs ?? '0.0'})
              </span>
            </div>
            <div className="crease-row" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              <span>Economy</span>
              <span className="mono">{Number(active.currentBowler?.economy || 0).toFixed(2)}</span>
            </div>
          </div>
        </div>
      )}

      <RecentBalls balls={match.lastSixBalls || []} />
    </section>
  );
}
