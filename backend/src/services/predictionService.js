import { AppError } from '../middleware/errorHandler.js';
import {
  buildMatchSnapshot,
  isPredictionOpen,
  isValidBucket,
  PREDICTION_BUCKETS,
} from '../domain/matchState.js';

export function createPredictionService(store, { onLeaderboardUpdate } = {}) {
  async function submitPrediction({ userId, matchId, innings, over, bucket }) {
    if (!isValidBucket(bucket)) {
      throw new AppError(
        400,
        `Invalid bucket "${bucket}". Choose one of: ${PREDICTION_BUCKETS.join(', ')}.`,
        'INVALID_BUCKET'
      );
    }

    const match = await store.getMatchById(matchId);
    if (!match) {
      throw new AppError(404, `Match "${matchId}" was not found.`, 'MATCH_NOT_FOUND');
    }

    if (innings !== 1 && innings !== 2) {
      throw new AppError(400, 'Innings must be 1 or 2.', 'INVALID_INNINGS');
    }

    if (!Number.isInteger(over) || over < 1 || over > match.maxOvers) {
      throw new AppError(
        400,
        `Over must be an integer between 1 and ${match.maxOvers}.`,
        'INVALID_OVER'
      );
    }

    const balls = await store.getBalls(matchId, 0);
    const snapshot = buildMatchSnapshot(match, balls);
    const inningsSummary = snapshot.innings[innings - 1];
    const currentLegalBalls =
      innings === snapshot.currentInnings
        ? snapshot.activeInnings.legalBalls
        : inningsSummary?.legalBalls || 0;

    const gate = isPredictionOpen({
      matchStatus: match.status,
      currentInnings: snapshot.currentInnings,
      currentLegalBalls,
      innings,
      over,
    });

    if (!gate.open) {
      throw new AppError(409, gate.reason, 'PREDICTION_CLOSED');
    }

    const prediction = await store.createPrediction({
      userId,
      matchId,
      innings,
      over,
      bucket,
    });

    return prediction;
  }

  async function getUserPredictions(userId, matchId) {
    const match = await store.getMatchById(matchId);
    if (!match) {
      throw new AppError(404, `Match "${matchId}" was not found.`, 'MATCH_NOT_FOUND');
    }
    const balls = await store.getBalls(matchId, 0);
    const snapshot = buildMatchSnapshot(match, balls);
    const predictions = await store.getUserPredictions(userId, matchId);

    return {
      predictions,
      openPredictionTarget: snapshot.openPredictionTarget,
      buckets: PREDICTION_BUCKETS,
      currentInnings: snapshot.currentInnings,
      currentOvers: snapshot.activeInnings.overs,
    };
  }

  async function settleOver(matchId, innings, over, actualRuns) {
    const settled = await store.settleOverPredictions(matchId, innings, over, actualRuns);
    if (settled.length > 0 && onLeaderboardUpdate) {
      const board = await store.getLeaderboard(matchId);
      onLeaderboardUpdate(matchId, {
        innings,
        over,
        actualRuns,
        settled,
        leaderboard: board,
      });
    }
    return settled;
  }

  async function getLeaderboard(matchId) {
    const match = await store.getMatchById(matchId);
    if (!match) {
      throw new AppError(404, `Match "${matchId}" was not found.`, 'MATCH_NOT_FOUND');
    }
    return store.getLeaderboard(matchId);
  }

  return {
    submitPrediction,
    getUserPredictions,
    settleOver,
    getLeaderboard,
  };
}
