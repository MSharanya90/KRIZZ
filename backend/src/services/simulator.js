import { isLegalDelivery, getNextDeliverySlot } from '../domain/cricketRules.js';
import { buildMatchSnapshot } from '../domain/matchState.js';
import { buildFallbackCommentary, generateAICommentary } from './ai/commentary.js';
import { formatBallEvent } from './matchService.js';

const WICKET_TYPES = ['caught', 'caught', 'bowled', 'lbw', 'run out'];

function chooseDeliveryOutcome(rand = Math.random) {
  const r = rand();
  if (r < 0.28) return { runs: 0, extras: 0, extraType: null, wicket: false };
  if (r < 0.60) return { runs: 1, extras: 0, extraType: null, wicket: false };
  if (r < 0.72) return { runs: 2, extras: 0, extraType: null, wicket: false };
  if (r < 0.75) return { runs: 3, extras: 0, extraType: null, wicket: false };
  if (r < 0.85) return { runs: 4, extras: 0, extraType: null, wicket: false };
  if (r < 0.90) return { runs: 6, extras: 0, extraType: null, wicket: false };
  if (r < 0.95) {
    const wt = WICKET_TYPES[Math.floor(rand() * WICKET_TYPES.length)];
    return { runs: 0, extras: 0, extraType: null, wicket: true, wicketType: wt };
  }
  if (r < 0.975) {
    const extraRuns = rand() < 0.85 ? 1 : 2;
    return { runs: 0, extras: extraRuns, extraType: 'wide', wicket: false };
  }
  if (r < 0.99) {
    const batRuns = rand() < 0.6 ? 0 : rand() < 0.8 ? 1 : 4;
    return { runs: batRuns, extras: 1, extraType: 'no-ball', wicket: false };
  }
  if (r < 0.995) {
    return { runs: 0, extras: 1, extraType: 'bye', wicket: false };
  }
  return { runs: 0, extras: 1, extraType: 'leg-bye', wicket: false };
}

/**
 * Continuous real-time cricket ball simulator.
 * - Generates deliveries at a fixed interval (default 3000ms) for the configured match.
 * - Persists every ball with a monotonically increasing seq number before broadcasting.
 * - Broadcasts immediately with deterministic commentary, then asynchronously enriches
 *   the line via the AI service without ever blocking the scoreboard or WS stream.
 * - Settles over predictions whenever a 6-legal-ball over completes.
 */
export function createMatchSimulator({
  store,
  matchId = 'demo',
  intervalMs = 3000,
  inningsBreakMs = 9000,
  matchResetMs = 15000,
  predictionService,
  emitBall,
  emitCommentaryUpdate,
  emitMatchStatus,
  enableAI = true,
  rng = Math.random,
}) {
  let timer = null;
  let running = false;
  let inFlight = false;
  let pauseUntil = 0;

  async function resetMatchCycle() {
    const match = await store.getMatchById(matchId);
    if (!match) return null;

    const resetData = {
      status: 'LIVE',
      currentInnings: 1,
      battingTeam: match.teamA,
      bowlingTeam: match.teamB,
      target: null,
      winner: null,
      statusText: match.toss || `${match.teamA} batting first`,
    };
    const updated = await store.resetMatchBalls(matchId, resetData);
    pauseUntil = 0;
    if (emitMatchStatus) {
      emitMatchStatus(matchId, {
        type: 'match_reset',
        matchId,
        status: updated.status,
        statusText: updated.statusText,
      });
    }
    return updated;
  }

  async function step({ forcedOutcome = null, ignorePause = false } = {}) {
    if (inFlight) return null;
    if (!ignorePause && pauseUntil && Date.now() < pauseUntil) return null;

    inFlight = true;
    try {
      let match = await store.getMatchById(matchId);
      if (!match) return null;

      // Transition out of completed match into a fresh demo cycle
      if (match.status === 'COMPLETED') {
        await resetMatchCycle();
        match = await store.getMatchById(matchId);
      }

      // Transition out of innings break into innings 2
      if (match.status === 'INNINGS_BREAK') {
        match = await store.updateMatch(matchId, {
          status: 'LIVE',
          currentInnings: 2,
          battingTeam: match.teamB,
          bowlingTeam: match.teamA,
          statusText: `${match.teamB} begin the chase for ${match.target}`,
        });
        if (emitMatchStatus) {
          emitMatchStatus(matchId, {
            type: 'match_status',
            matchId,
            status: match.status,
            currentInnings: 2,
            target: match.target,
            statusText: match.statusText,
          });
        }
      }

      const existingBalls = await store.getBalls(matchId, 0);
      const snapshotBefore = buildMatchSnapshot(match, existingBalls);
      const activeBefore = snapshotBefore.activeInnings;
      const innings = snapshotBefore.currentInnings;

      const { over, ball: ballNumber } = getNextDeliverySlot(activeBefore.legalBalls);
      const outcome = forcedOutcome || chooseDeliveryOutcome(rng);
      const legal = isLegalDelivery(outcome.extraType);
      const totalRuns = (outcome.runs || 0) + (outcome.extras || 0);

      // Build deterministic commentary synchronously so WS broadcast never waits on AI
      const fallbackCommentary = buildFallbackCommentary({
        seq: snapshotBefore.lastSeq + 1,
        over,
        ball: ballNumber,
        batter: activeBefore.striker.name,
        bowler: activeBefore.currentBowler.name,
        runs: outcome.runs || 0,
        extras: outcome.extras || 0,
        extraType: outcome.extraType || null,
        wicket: Boolean(outcome.wicket),
        wicketType: outcome.wicketType || null,
      });

      const ballRecordInput = {
        innings,
        over,
        ball: ballNumber,
        legal,
        runs: outcome.runs || 0,
        extras: outcome.extras || 0,
        extraType: outcome.extraType || null,
        totalRuns,
        wicket: Boolean(outcome.wicket),
        wicketType: outcome.wicket ? outcome.wicketType || 'caught' : null,
        dismissedBatter: outcome.wicket ? activeBefore.striker.name : null,
        batter: activeBefore.striker.name,
        nonStriker: activeBefore.nonStriker.name,
        bowler: activeBefore.currentBowler.name,
        commentary: fallbackCommentary,
        aiEnhanced: false,
      };

      // Predict post-ball innings state to persist accurate match status
      const simulatedList = [
        ...existingBalls,
        { ...ballRecordInput, seq: snapshotBefore.lastSeq + 1 },
      ];
      const snapshotAfter = buildMatchSnapshot(match, simulatedList);
      const activeAfter = snapshotAfter.activeInnings;

      const matchUpdate = {
        status: 'LIVE',
        currentInnings: innings,
        battingTeam: activeAfter.team,
        bowlingTeam: activeAfter.bowlingTeam,
        target: snapshotAfter.target,
        statusText: snapshotAfter.statusText,
      };

      if (innings === 1 && activeAfter.complete) {
        const target = activeAfter.runs + 1;
        matchUpdate.status = 'INNINGS_BREAK';
        matchUpdate.currentInnings = 2;
        matchUpdate.target = target;
        matchUpdate.battingTeam = match.teamB;
        matchUpdate.bowlingTeam = match.teamA;
        matchUpdate.statusText = `Innings break · ${match.teamB} need ${target} to win`;
        pauseUntil = Date.now() + inningsBreakMs;
      } else if (innings === 2 && activeAfter.complete) {
        const target = snapshotAfter.target || snapshotBefore.innings[0].runs + 1;
        const inn1Runs = snapshotBefore.innings[0].runs;
        let winner;
        let statusText;
        if (activeAfter.runs >= target) {
          const wicketsLeft = Math.max(0, 10 - activeAfter.wickets);
          winner = match.teamB;
          statusText = `${match.teamB} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
        } else if (activeAfter.runs === inn1Runs) {
          winner = 'Tie';
          statusText = 'Match tied!';
        } else {
          const runMargin = inn1Runs - activeAfter.runs;
          winner = match.teamA;
          statusText = `${match.teamA} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
        }
        matchUpdate.status = 'COMPLETED';
        matchUpdate.winner = winner;
        matchUpdate.statusText = statusText;
        pauseUntil = Date.now() + matchResetMs;
      }

      // Persist ball + match update atomically
      const { ball: savedBall, match: updatedMatch } = await store.appendBall(
        matchId,
        ballRecordInput,
        matchUpdate
      );

      // Compute final snapshot with authoritative match fields
      const finalSnapshot = buildMatchSnapshot(updatedMatch, [...existingBalls, savedBall]);
      finalSnapshot.matchStatus = updatedMatch.status;

      // Broadcast ball event IMMEDIATELY (independent of AI commentary)
      const wireEvent = formatBallEvent(savedBall, finalSnapshot);
      if (emitBall) {
        emitBall(matchId, wireEvent);
      }

      // Settle predictions if this legal ball completed an over
      const completedOverNow = legal && activeAfter.legalBalls % 6 === 0;
      if (completedOverNow && predictionService) {
        const overRuns = simulatedList
          .filter((b) => b.innings === innings && b.over === over)
          .reduce((sum, b) => sum + (b.totalRuns ?? b.runs + (b.extras || 0)), 0);
        await predictionService.settleOver(matchId, innings, over, overRuns);
      } else if (activeAfter.complete && !completedOverNow && predictionService) {
        // Handle innings ending mid-over (e.g. all out or target chased)
        const partialOverRuns = simulatedList
          .filter((b) => b.innings === innings && b.over === over)
          .reduce((sum, b) => sum + (b.totalRuns ?? b.runs + (b.extras || 0)), 0);
        await predictionService.settleOver(matchId, innings, over, partialOverRuns);
      }

      // Asynchronously upgrade commentary via AI without blocking delivery flow
      if (enableAI) {
        void enhanceCommentaryAsync(savedBall, emitCommentaryUpdate);
      }

      return wireEvent;
    } finally {
      inFlight = false;
    }
  }

  async function enhanceCommentaryAsync(savedBall, emitter) {
    try {
      const enhanced = await generateAICommentary(savedBall);
      if (!enhanced) return;
      await store.updateBallCommentary(savedBall.matchId, savedBall.seq, enhanced);
      if (emitter) {
        emitter(savedBall.matchId, {
          type: 'commentary_update',
          matchId: savedBall.matchId,
          seq: savedBall.seq,
          commentary: enhanced,
        });
      }
    } catch {
      // Never crash or delay the match engine for AI failures
    }
  }

  function start() {
    if (running) return { running: true, intervalMs };
    running = true;
    timer = setInterval(() => {
      step().catch((err) => console.error('[simulator] step error:', err.message));
    }, intervalMs);
    // Do not prevent graceful Node shutdown in tests
    if (timer.unref) timer.unref();
    return { running: true, intervalMs };
  }

  function stop() {
    running = false;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    return { running: false };
  }

  function status() {
    return { running, intervalMs, matchId, paused: Date.now() < pauseUntil };
  }

  return { start, stop, step, resetMatchCycle, status };
}
