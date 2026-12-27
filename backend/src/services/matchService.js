import { AppError } from '../middleware/errorHandler.js';
import { buildMatchSnapshot } from '../domain/matchState.js';
import { askTheMatch } from './ai/askMatch.js';

/**
 * Formats a persisted ball record into the exact real-time wire contract.
 */
export function formatBallEvent(ball, snapshot = null) {
  const base = {
    type: 'ball',
    seq: ball.seq,
    matchId: ball.matchId,
    innings: ball.innings,
    over: ball.over,
    ball: ball.ball,
    runs: ball.runs,
    wicket: ball.wicket,
    extras: ball.extras,
    commentary: ball.commentary,
    // Contextual metadata for instant client scoreboard updates
    legal: ball.legal,
    extraType: ball.extraType || null,
    totalRuns: ball.totalRuns ?? ball.runs + (ball.extras || 0),
    wicketType: ball.wicketType || null,
    dismissedBatter: ball.dismissedBatter || null,
    batter: ball.batter,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    createdAt: ball.createdAt,
  };

  if (snapshot) {
    const active = snapshot.activeInnings;
    base.matchStatus = snapshot.matchStatus;
    base.statusText = snapshot.statusText;
    base.score = active.runs;
    base.wickets = active.wickets;
    base.overs = active.overs;
    base.runRate = active.runRate;
    base.requiredRunRate = active.requiredRunRate;
    base.target = snapshot.target;
    base.battingTeam = snapshot.battingTeam;
    base.bowlingTeam = snapshot.bowlingTeam;
    base.striker = active.striker;
    base.nonStrikerStats = active.nonStriker;
    base.currentBowlerStats = active.currentBowler;
    base.openPredictionTarget = snapshot.openPredictionTarget;
  }

  return base;
}

export function createMatchService(store) {
  async function ensureMatch(matchId) {
    const match = await store.getMatchById(matchId);
    if (!match) {
      throw new AppError(404, `Match "${matchId}" was not found.`, 'MATCH_NOT_FOUND');
    }
    return match;
  }

  async function listMatches() {
    const matches = await store.listMatches();
    const enriched = await Promise.all(
      matches.map(async (match) => {
        const balls = await store.getBalls(match.id, 0);
        const snapshot = buildMatchSnapshot(match, balls);
        return {
          id: match.id,
          title: match.title,
          series: match.series,
          venue: match.venue,
          format: match.format,
          maxOvers: match.maxOvers,
          teamA: match.teamA,
          teamAShort: match.teamAShort,
          teamB: match.teamB,
          teamBShort: match.teamBShort,
          toss: match.toss,
          status: match.status,
          statusText: snapshot.statusText,
          currentInnings: snapshot.currentInnings,
          battingTeam: snapshot.battingTeam,
          bowlingTeam: snapshot.bowlingTeam,
          target: snapshot.target,
          winner: match.winner,
          lastSeq: snapshot.lastSeq,
          startTime: match.startTime,
          innings: snapshot.innings.map((inn) => ({
            team: inn.team,
            short: inn.short,
            runs: inn.runs,
            wickets: inn.wickets,
            overs: inn.overs,
            runRate: inn.runRate,
            legalBalls: inn.legalBalls,
          })),
          lastSixBalls: snapshot.lastSixBalls,
          openPredictionTarget: snapshot.openPredictionTarget,
        };
      })
    );
    return enriched;
  }

  async function getMatchDetail(matchId) {
    const match = await ensureMatch(matchId);
    const balls = await store.getBalls(matchId, 0);
    const snapshot = buildMatchSnapshot(match, balls);
    return {
      match: {
        id: match.id,
        title: match.title,
        series: match.series,
        venue: match.venue,
        format: match.format,
        maxOvers: match.maxOvers,
        teamA: match.teamA,
        teamAShort: match.teamAShort,
        teamB: match.teamB,
        teamBShort: match.teamBShort,
        toss: match.toss,
        status: match.status,
        winner: match.winner,
        startTime: match.startTime,
        ...snapshot,
      },
      balls: balls.map((b) => formatBallEvent(b)),
    };
  }

  async function getBallsSince(matchId, sinceSeq = 0) {
    await ensureMatch(matchId);
    const parsedSince = Number.isFinite(Number(sinceSeq)) ? Math.max(0, Math.floor(Number(sinceSeq))) : 0;
    const balls = await store.getBalls(matchId, parsedSince);
    return balls.map((b) => formatBallEvent(b));
  }

  async function askMatchQuestion(matchId, question) {
    const match = await ensureMatch(matchId);
    const balls = await store.getBalls(matchId, 0);
    const snapshot = buildMatchSnapshot(match, balls);
    const answer = await askTheMatch(question, match, snapshot);
    return { answer };
  }

  return {
    ensureMatch,
    listMatches,
    getMatchDetail,
    getBallsSince,
    askMatchQuestion,
    formatBallEvent,
  };
}
