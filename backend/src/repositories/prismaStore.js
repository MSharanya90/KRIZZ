import { AppError } from '../middleware/errorHandler.js';
import { scorePrediction } from '../domain/matchState.js';

/**
 * PostgreSQL-backed store powered by Prisma ORM.
 * Uses database transactions and row-level atomic updates to guarantee
 * monotonically increasing ball sequence numbers per match.
 */
export function createPrismaStore(prisma) {
  return {
    kind: 'prisma',

    async findUserByEmail(email) {
      return prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    },

    async findUserById(id) {
      return prisma.user.findUnique({ where: { id } });
    },

    async createUser({ email, passwordHash, name, role = 'FAN' }) {
      try {
        return await prisma.user.create({
          data: {
            email: email.toLowerCase(),
            passwordHash,
            name,
            role,
          },
        });
      } catch (err) {
        if (err?.code === 'P2002') {
          throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
        }
        throw err;
      }
    },

    async listMatches() {
      return prisma.match.findMany({
        orderBy: [{ status: 'asc' }, { startTime: 'asc' }],
      });
    },

    async getMatchById(id) {
      return prisma.match.findUnique({ where: { id } });
    },

    async upsertMatch(data) {
      return prisma.match.upsert({
        where: { id: data.id },
        update: {
          title: data.title,
          series: data.series,
          venue: data.venue,
          format: data.format,
          maxOvers: data.maxOvers,
          teamA: data.teamA,
          teamAShort: data.teamAShort,
          teamB: data.teamB,
          teamBShort: data.teamBShort,
          roster: data.roster,
        },
        create: data,
      });
    },

    async updateMatch(id, data) {
      return prisma.match.update({ where: { id }, data });
    },

    async getBalls(matchId, sinceSeq = 0) {
      return prisma.ball.findMany({
        where: {
          matchId,
          seq: { gt: Math.max(0, Number(sinceSeq) || 0) },
        },
        orderBy: { seq: 'asc' },
      });
    },

    async appendBall(matchId, ballData, matchUpdate = {}) {
      return prisma.$transaction(async (tx) => {
        // Atomic increment on the match row serializes concurrent writers for this match
        const updatedMatch = await tx.match.update({
          where: { id: matchId },
          data: {
            lastSeq: { increment: 1 },
            ...matchUpdate,
          },
        });

        const seq = updatedMatch.lastSeq;
        const ball = await tx.ball.create({
          data: {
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
          },
        });

        return { ball, match: updatedMatch };
      });
    },

    async updateBallCommentary(matchId, seq, commentary) {
      return prisma.ball.update({
        where: { matchId_seq: { matchId, seq } },
        data: { commentary, aiEnhanced: true },
      });
    },

    async resetMatchBalls(matchId, matchResetData) {
      return prisma.$transaction(async (tx) => {
        await tx.ball.deleteMany({ where: { matchId } });
        await tx.prediction.deleteMany({ where: { matchId } });
        await tx.leaderboardEntry.deleteMany({ where: { matchId } });
        return tx.match.update({
          where: { id: matchId },
          data: {
            ...matchResetData,
            lastSeq: 0,
          },
        });
      });
    },

    async createPrediction({ userId, matchId, innings, over, bucket }) {
      try {
        return await prisma.prediction.create({
          data: { userId, matchId, innings, over, bucket, status: 'PENDING' },
        });
      } catch (err) {
        if (err?.code === 'P2002') {
          throw new AppError(
            409,
            `You already submitted a prediction for Innings ${innings}, Over ${over}.`,
            'DUPLICATE_PREDICTION'
          );
        }
        throw err;
      }
    },

    async getUserPredictions(userId, matchId) {
      return prisma.prediction.findMany({
        where: { userId, matchId },
        orderBy: [{ innings: 'desc' }, { over: 'desc' }],
      });
    },

    async settleOverPredictions(matchId, innings, over, actualRuns) {
      return prisma.$transaction(async (tx) => {
        const pending = await tx.prediction.findMany({
          where: { matchId, innings, over, status: 'PENDING' },
          include: { user: { select: { id: true, name: true } } },
        });

        const settled = [];
        for (const pred of pending) {
          const { points, outcome } = scorePrediction(pred.bucket, actualRuns);
          const updated = await tx.prediction.update({
            where: { id: pred.id },
            data: {
              actualRuns,
              points,
              status: 'SETTLED',
              settledAt: new Date(),
            },
          });

          await tx.leaderboardEntry.upsert({
            where: { matchId_userId: { matchId, userId: pred.userId } },
            update: {
              userName: pred.user.name,
              totalPoints: { increment: points },
              correctPredictions: { increment: outcome === 'EXACT' ? 1 : 0 },
              adjacentPredictions: { increment: outcome === 'ADJACENT' ? 1 : 0 },
              totalPredictions: { increment: 1 },
            },
            create: {
              matchId,
              userId: pred.userId,
              userName: pred.user.name,
              totalPoints: points,
              correctPredictions: outcome === 'EXACT' ? 1 : 0,
              adjacentPredictions: outcome === 'ADJACENT' ? 1 : 0,
              totalPredictions: 1,
            },
          });

          settled.push({ ...updated, outcome, userName: pred.user.name });
        }

        return settled;
      });
    },

    async getLeaderboard(matchId, limit = 50) {
      const entries = await prisma.leaderboardEntry.findMany({
        where: { matchId },
        orderBy: [
          { totalPoints: 'desc' },
          { correctPredictions: 'desc' },
          { updatedAt: 'asc' },
        ],
        take: limit,
      });

      return entries.map((entry, idx) => ({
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
      const rows = await prisma.chatMessage.findMany({
        where: { matchId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return rows.reverse();
    },

    async createChatMessage({ matchId, userId, userName, text }) {
      return prisma.chatMessage.create({
        data: { matchId, userId, userName, text },
      });
    },
  };
}
