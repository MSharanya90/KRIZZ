import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bucketForRuns,
  scorePrediction,
  isPredictionOpen,
  getOpenPredictionTarget,
} from '../src/domain/matchState.js';
import { createTestHarness } from './helpers.js';

test('bucketForRuns maps totals into 0-5, 6-10, 11+', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');
  assert.equal(bucketForRuns(24), '11+');
});

test('scorePrediction awards 10 exact, 3 adjacent, 0 miss', () => {
  assert.deepEqual(scorePrediction('0-5', 4), { points: 10, outcome: 'EXACT', actualBucket: '0-5' });
  assert.deepEqual(scorePrediction('6-10', 8), { points: 10, outcome: 'EXACT', actualBucket: '6-10' });
  assert.deepEqual(scorePrediction('11+', 15), { points: 10, outcome: 'EXACT', actualBucket: '11+' });

  assert.deepEqual(scorePrediction('0-5', 7), { points: 3, outcome: 'ADJACENT', actualBucket: '6-10' });
  assert.deepEqual(scorePrediction('6-10', 3), { points: 3, outcome: 'ADJACENT', actualBucket: '0-5' });
  assert.deepEqual(scorePrediction('6-10', 12), { points: 3, outcome: 'ADJACENT', actualBucket: '11+' });
  assert.deepEqual(scorePrediction('11+', 9), { points: 3, outcome: 'ADJACENT', actualBucket: '6-10' });

  assert.deepEqual(scorePrediction('0-5', 14), { points: 0, outcome: 'MISS', actualBucket: '11+' });
  assert.deepEqual(scorePrediction('11+', 2), { points: 0, outcome: 'MISS', actualBucket: '0-5' });
});

test('predictions close when an over starts', () => {
  assert.equal(
    isPredictionOpen({ matchStatus: 'LIVE', currentInnings: 1, currentLegalBalls: 0, innings: 1, over: 1 }).open,
    true
  );
  // 1 legal ball bowled -> over 1 is now locked, over 2 is open
  assert.equal(
    isPredictionOpen({ matchStatus: 'LIVE', currentInnings: 1, currentLegalBalls: 1, innings: 1, over: 1 }).open,
    false
  );
  assert.equal(
    isPredictionOpen({ matchStatus: 'LIVE', currentInnings: 1, currentLegalBalls: 1, innings: 1, over: 2 }).open,
    true
  );
  assert.deepEqual(
    getOpenPredictionTarget({ matchStatus: 'LIVE', maxOvers: 20, currentInnings: 1, currentLegalBalls: 0 }),
    { innings: 1, over: 1 }
  );
  assert.deepEqual(
    getOpenPredictionTarget({ matchStatus: 'LIVE', maxOvers: 20, currentInnings: 1, currentLegalBalls: 1 }),
    { innings: 1, over: 2 }
  );
});

test('simulator automatically settles over predictions and ranks leaderboard', async () => {
  const harness = await createTestHarness({ maxOvers: 2 });
  try {
    const u1 = await harness.authService.signup({
      email: 'exact@example.com',
      password: 'password123',
      name: 'Exact Fan',
    });
    const u2 = await harness.authService.signup({
      email: 'adj@example.com',
      password: 'password123',
      name: 'Adjacent Fan',
    });
    const u3 = await harness.authService.signup({
      email: 'miss@example.com',
      password: 'password123',
      name: 'Miss Fan',
    });

    await harness.predictionService.submitPrediction({
      userId: u1.user.id,
      matchId: 'demo',
      innings: 1,
      over: 1,
      bucket: '11+',
    });
    await harness.predictionService.submitPrediction({
      userId: u2.user.id,
      matchId: 'demo',
      innings: 1,
      over: 1,
      bucket: '6-10',
    });
    await harness.predictionService.submitPrediction({
      userId: u3.user.id,
      matchId: 'demo',
      innings: 1,
      over: 1,
      bucket: '0-5',
    });

    // Duplicate prediction rejected with 409
    await assert.rejects(
      () =>
        harness.predictionService.submitPrediction({
          userId: u1.user.id,
          matchId: 'demo',
          innings: 1,
          over: 1,
          bucket: '0-5',
        }),
      (err) => err.statusCode === 409
    );

    // Bowl 6 legal balls totaling 12 runs (11+ bucket)
    for (let i = 0; i < 6; i++) {
      await harness.simulator.step({
        forcedOutcome: { runs: 2, extras: 0, extraType: null, wicket: false },
      });
    }

    const board = await harness.predictionService.getLeaderboard('demo');
    assert.equal(board.length, 3);
    assert.equal(board[0].name, 'Exact Fan');
    assert.equal(board[0].totalPoints, 10);
    assert.equal(board[0].correctPredictions, 1);
    assert.equal(board[1].name, 'Adjacent Fan');
    assert.equal(board[1].totalPoints, 3);
    assert.equal(board[2].name, 'Miss Fan');
    assert.equal(board[2].totalPoints, 0);
  } finally {
    await harness.close();
  }
});
