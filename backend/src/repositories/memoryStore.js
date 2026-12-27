import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import { scorePrediction } from '../domain/matchState.js';

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

/**
 * In-memory repository matching the exact prismaStore contract.
 * Used for automated test suites and optional STORAGE_MODE=memory local demos.
 */
export function createMemoryStore() {
  const users = new Map();
  const usersByEmail = new Map();
  const matches = new Map();
  const ballsByMatch = new Map();
  const predictions = new Map();
  const predictionUnique = new Set();
  const chatByMatch = new Map();
  const leaderboard = new Map();

  return {
    kind: 'memory',

    async findUserByEmail(email) {
      const user = usersByEmail.get(email.toLowerCase());
      return user ? clone(user) : null;
    },

    async findUserById(id) {
      const user = users.get(id);
      return user ? clone(user) : null;
    },

    async createUser({ email, passwordHash, name, role = 'FAN' }) {
      const normalized = email.toLowerCase();
      if (usersByEmail.has(normalized)) {
        throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
      }
      const now = new Date();
      const user = {
        id: crypto.randomUUID(),
        email: normalized,
        passwordHash,
        name,
        role,
        createdAt: now,
        updatedAt: now,
      };
      users.set(user.id, user);
      usersByEmail.set(normalized, user);
      return clone(user);
    },

    async listMatches() {
      const list = Array.from(matches.values()).map(clone);
      const order = { LIVE: 0, INNINGS_BREAK: 1, UPCOMING: 2, COMPLETED: 3 };
      return list.sort(
        (a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || new Date(a.startTime) - new Date(b.startTime)
      );
    },

    async getMatchById(id) {
      const match = matches.get(id);
      return match ? clone(match) : null;
    },

    async upsertMatch(data) {
      const existing = matches.get(data.id);
      if (existing) {
        const updated = {
          ...existing,
          title: data.title,
          series: data.series,
          venue: data.venue,
          format: data.format,
          maxOvers: data.maxOvers,
          teamA: data.teamA,
          teamAShort: data.teamAShort,
          teamB: data.teamB,
          teamBShort: data.teamBShort,
          roster: clone(data.roster),
          updatedAt: new Date(),
        };
        matches.set(data.id, updated);
        return clone(updated);
      }
      const now = new Date();
      const created = {
        lastSeq: 0,
        toss: null,
        target: null,
        winner: null,
        statusText: null,
        currentInnings: 1,
        battingTeam: null,
        bowlingTeam: null,
        ...clone(data),
        createdAt: now,
        updatedAt: now,
      };
      matches.set(data.id, created);
      if (!ballsByMatch.has(data.id)) ballsByMatch.set(data.id, []);
      if (!chatByMatch.has(data.id)) chatByMatch.set(data.id, []);
      if (!leaderboard.has(data.id)) leaderboard.set(data.id, new Map());
      return clone(created);
    },

    async updateMatch(id, data) {
      const existing = matches.get(id);
      if (!existing) throw new AppError(404, 'Match not found.', 'NOT_FOUND');
      const updated = { ...existing, ...clone(data), updatedAt: new Date() };
      matches.set(id, updated);
      return clone(updated);
    },

    async getBalls(matchId, sinceSeq = 0) {
      const list = ballsByMatch.get(matchId) || [];
      const minSeq = Math.max(0, Number(sinceSeq) || 0);
      return list.filter((b) => b.seq > minSeq).sort((a, b) => a.seq - b.seq).map(clone);
    },

    async appendBall(matchId, ballData, matchUpdate = {}) {
      const match = matches.get(matchId);
      if (!match) throw new AppError(404, 'Match not found.', 'NOT_FOUND');

      const seq = (match.lastSeq || 0) + 1;
      const updatedMatch = {
        ...match,
        ...clone(matchUpdate),
        lastSeq: seq,
        updatedAt: new Date(),
      };
      matches.set(matchId, updatedMatch);

      const ball = {
        id: crypto.randomUUID(),
        matchId,
        seq,
        innings: ballData.innings,
        over: ballData.over,
        ball: ballData.ball,
        legal: ballData.legal,
        runs: ballData.runs,
        extras: ballData.extras,
        extraType: ballData.extraType || null,
        totalRuns: ballData.totalRuns,
        wicket: ballData.wicket,
        wicketType: ballData.wicketType || null,
        dismissedBatter: ballData.dismissedBatter || null,
        batter: ballData.batter,
        nonStriker: ballData.nonStriker,
        bowler: ballData.bowler,
        commentary: ballData.commentary,
        aiEnhanced: Boolean(ballData.aiEnhanced),
        createdAt: new Date(),
      };

      const list = ballsByMatch.get(matchId) || [];
      list.push(ball);
      ballsByMatch.set(matchId, list);
      return { ball: clone(ball), match: clone(updatedMatch) };
    },

    async updateBallCommentary(matchId, seq, commentary) {
      const list = ballsByMatch.get(matchId) || [];
      const ball = list.find((b) => b.seq === seq);
      if (!ball) return null;
      ball.commentary = commentary;
      ball.aiEnhanced = true;
      return clone(ball);
    },

    async resetMatchBalls(matchId, matchResetData) {
      const match = matches.get(matchId);
      if (!match) throw new AppError(404, 'Match not found.', 'NOT_FOUND');
      ballsByMatch.set(matchId, []);
      for (const [key, pred] of predictions.entries()) {
        if (pred.matchId === matchId) {
          predictions.delete(key);
          predictionUnique.delete(`${pred.userId}:${pred.matchId}:${pred.innings}:${pred.over}`);
        }
      }
      leaderboard.set(matchId, new Map());
      const updated = { ...match, ...clone(matchResetData), lastSeq: 0, updatedAt: new Date() };
      matches.set(matchId, updated);
      return clone(updated);
    },

    async createPrediction({ userId, matchId, innings, over, bucket }) {
      const uniq = `${userId}:${matchId}:${innings}:${over}`;
      if (predictionUnique.has(uniq)) {
        throw new AppError(
          409,
          `You already submitted a prediction for Innings ${innings}, Over ${over}.`,
          'DUPLICATE_PREDICTION'
        );
      }
      const pred = {
        id: crypto.randomUUID(),
        userId,
        matchId,
        innings,
        over,
        bucket,
        actualRuns: null,
        points: null,
        status: 'PENDING',
        createdAt: new Date(),
        settledAt: null,
      };
      predictions.set(pred.id, pred);
      predictionUnique.add(uniq);
      return clone(pred);
    },

    async getUserPredictions(userId, matchId) {
      return Array.from(predictions.values())
        .filter((p) => p.userId === userId && p.matchId === matchId)
        .sort((a, b) => b.innings - a.innings || b.over - a.over)
        .map(clone);
    },

    async settleOverPredictions(matchId, innings, over, actualRuns) {
      if (!leaderboard.has(matchId)) leaderboard.set(matchId, new Map());
      const matchBoard = leaderboard.get(matchId);
      const settled = [];

      for (const pred of predictions.values()) {
        if (
          pred.matchId === matchId &&
          pred.innings === innings &&
          pred.over === over &&
          pred.status === 'PENDING'
        ) {
          const { points, outcome } = scorePrediction(pred.bucket, actualRuns);
          pred.actualRuns = actualRuns;
          pred.points = points;
          pred.status = 'SETTLED';
          pred.settledAt = new Date();

          const user = users.get(pred.userId);
          const userName = user?.name || 'Fan';

          const existing = matchBoard.get(pred.userId) || {
            userId: pred.userId,
            userName,
            totalPoints: 0,
            correctPredictions: 0,
            adjacentPredictions: 0,
            totalPredictions: 0,
            updatedAt: new Date(),
          };
          existing.userName = userName;
          existing.totalPoints += points;
          if (outcome === 'EXACT') existing.correctPredictions += 1;
          if (outcome === 'ADJACENT') existing.adjacentPredictions += 1;
          existing.totalPredictions += 1;
          existing.updatedAt = new Date();
          matchBoard.set(pred.userId, existing);

          settled.push({ ...clone(pred), outcome, userName });
        }
      }

      return settled;
    },

    async getLeaderboard(matchId, limit = 50) {
      const matchBoard = leaderboard.get(matchId) || new Map();
      return Array.from(matchBoard.values())
        .sort(
          (a, b) =>
            b.totalPoints - a.totalPoints ||
            b.correctPredictions - a.correctPredictions ||
            a.updatedAt - b.updatedAt
        )
        .slice(0, limit)
        .map((entry, idx) => ({
          rank: idx + 1,
          userId: entry.userId,
          name: entry.userName,
          totalPoints: entry.totalPoints,
          correctPredictions: entry.correctPredictions,
          adjacentPredictions: entry.adjacentPredictions,
          totalPredictions: entry.totalPredictions,
        }));
    },

    async getChatMessages(matchId, limit = 50) {
      const list = chatByMatch.get(matchId) || [];
      return list.slice(-limit).map(clone);
    },

    async createChatMessage({ matchId, userId, userName, text }) {
      const msg = {
        id: crypto.randomUUID(),
        matchId,
        userId,
        userName,
        text,
        createdAt: new Date(),
      };
      const list = chatByMatch.get(matchId) || [];
      list.push(msg);
      if (list.length > 500) list.shift();
      chatByMatch.set(matchId, list);
      return clone(msg);
    },
  };
}
