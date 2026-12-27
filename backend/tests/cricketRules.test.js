import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOvers,
  isLegalDelivery,
  calculateRunRate,
  calculateRequiredRunRate,
  getNextDeliverySlot,
  shouldRotateStrike,
  formatBallBadge,
} from '../src/domain/cricketRules.js';
import { buildMatchSnapshot } from '../src/domain/matchState.js';
import { DEMO_MATCHES } from '../src/data/demoMatches.js';
import { createTestHarness } from './helpers.js';

test('overs calculation formats legal deliveries correctly', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(1), '0.1');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(7), '1.1');
  assert.equal(formatOvers(120), '20.0');
});

test('legal vs illegal delivery detection', () => {
  assert.equal(isLegalDelivery(null), true);
  assert.equal(isLegalDelivery('bye'), true);
  assert.equal(isLegalDelivery('leg-bye'), true);
  assert.equal(isLegalDelivery('wide'), false);
  assert.equal(isLegalDelivery('no-ball'), false);
});

test('run rate and required run rate calculations', () => {
  assert.equal(calculateRunRate(0, 0), 0);
  assert.equal(calculateRunRate(12, 6), 12);
  assert.equal(calculateRunRate(50, 30), 10);
  assert.equal(calculateRunRate(45, 34), 7.94);

  assert.equal(calculateRequiredRunRate(180, 100, 60, 20), 8);
  assert.equal(calculateRequiredRunRate(120, 120, 60, 20), 0);
  assert.equal(calculateRequiredRunRate(null, 50, 30, 20), null);
});

test('strike rotation handles odd runs and end-of-over swap cleanly', () => {
  assert.equal(shouldRotateStrike({ runs: 1, extras: 0, extraType: null, legal: true, isOverComplete: false }), true);
  assert.equal(shouldRotateStrike({ runs: 2, extras: 0, extraType: null, legal: true, isOverComplete: false }), false);
  assert.equal(shouldRotateStrike({ runs: 0, extras: 0, extraType: null, legal: true, isOverComplete: true }), true);
  // Single on last ball of over cancels out the end-of-over swap
  assert.equal(shouldRotateStrike({ runs: 1, extras: 0, extraType: null, legal: true, isOverComplete: true }), false);
  // 1 wide penalty does not rotate strike
  assert.equal(shouldRotateStrike({ runs: 0, extras: 1, extraType: 'wide', legal: false, isOverComplete: false }), false);
});

test('next delivery slot and ball badges handle wides, no-balls, wickets', () => {
  assert.deepEqual(getNextDeliverySlot(0), { over: 1, ball: 1 });
  assert.deepEqual(getNextDeliverySlot(5), { over: 1, ball: 6 });
  assert.deepEqual(getNextDeliverySlot(6), { over: 2, ball: 1 });

  assert.equal(formatBallBadge({ wicket: true, runs: 0 }), 'W');
  assert.equal(formatBallBadge({ wicket: false, extraType: 'wide', extras: 1 }), 'Wd');
  assert.equal(formatBallBadge({ wicket: false, extraType: 'wide', extras: 2 }), '2wd');
  assert.equal(formatBallBadge({ wicket: false, extraType: 'no-ball', runs: 4, extras: 1 }), '5nb');
  assert.equal(formatBallBadge({ wicket: false, extraType: null, runs: 6 }), '6');
});

test('wides and no-balls add runs without advancing legal ball count, and wickets replace batter', async () => {
  const harness = await createTestHarness({ maxOvers: 2 });
  try {
    const b1 = await harness.simulator.step({
      forcedOutcome: { runs: 0, extras: 1, extraType: 'wide', wicket: false },
    });
    assert.equal(b1.seq, 1);
    assert.equal(b1.legal, false);
    assert.equal(b1.score, 1);
    assert.equal(b1.overs, '0.0');

    const b2 = await harness.simulator.step({
      forcedOutcome: { runs: 4, extras: 1, extraType: 'no-ball', wicket: false },
    });
    assert.equal(b2.seq, 2);
    assert.equal(b2.legal, false);
    assert.equal(b2.score, 6);
    assert.equal(b2.overs, '0.0');

    const b3 = await harness.simulator.step({
      forcedOutcome: { runs: 0, extras: 0, extraType: null, wicket: true, wicketType: 'bowled' },
    });
    assert.equal(b3.seq, 3);
    assert.equal(b3.legal, true);
    assert.equal(b3.wickets, 1);
    assert.equal(b3.overs, '0.1');

    // Verify ball sequence monotonicity & batter replacement
    const detail = await harness.matchService.getMatchDetail('demo');
    assert.deepEqual(
      detail.balls.map((b) => b.seq),
      [1, 2, 3]
    );
    assert.equal(detail.match.activeInnings.striker.name, 'Vihaan Deshmukh');
    assert.equal(detail.match.activeInnings.extras, 2);
    assert.equal(detail.match.activeInnings.runs, 6);
  } finally {
    await harness.close();
  }
});

test('over transition rotates strike and bowler after 6 legal balls', async () => {
  const match = { ...DEMO_MATCHES[0], maxOvers: 2 };
  const balls = [
    { seq: 1, innings: 1, over: 1, ball: 1, legal: true, runs: 0, extras: 0, totalRuns: 0, wicket: false, batter: 'Aarav Sharma', nonStriker: 'Rohan Kulkarni', bowler: 'Arjun Nair' },
    { seq: 2, innings: 1, over: 1, ball: 2, legal: true, runs: 2, extras: 0, totalRuns: 2, wicket: false, batter: 'Aarav Sharma', nonStriker: 'Rohan Kulkarni', bowler: 'Arjun Nair' },
    { seq: 3, innings: 1, over: 1, ball: 3, legal: true, runs: 4, extras: 0, totalRuns: 4, wicket: false, batter: 'Aarav Sharma', nonStriker: 'Rohan Kulkarni', bowler: 'Arjun Nair' },
    { seq: 4, innings: 1, over: 1, ball: 4, legal: true, runs: 0, extras: 0, totalRuns: 0, wicket: false, batter: 'Aarav Sharma', nonStriker: 'Rohan Kulkarni', bowler: 'Arjun Nair' },
    { seq: 5, innings: 1, over: 1, ball: 5, legal: true, runs: 0, extras: 0, totalRuns: 0, wicket: false, batter: 'Aarav Sharma', nonStriker: 'Rohan Kulkarni', bowler: 'Arjun Nair' },
    { seq: 6, innings: 1, over: 1, ball: 6, legal: true, runs: 0, extras: 0, totalRuns: 0, wicket: false, batter: 'Aarav Sharma', nonStriker: 'Rohan Kulkarni', bowler: 'Arjun Nair' },
  ];

  const snapshot = buildMatchSnapshot(match, balls);
  assert.equal(snapshot.activeInnings.overs, '1.0');
  assert.equal(snapshot.activeInnings.runs, 6);
  // End of over swaps strike to Rohan Kulkarni and switches bowler away from Arjun Nair
  assert.equal(snapshot.activeInnings.striker.name, 'Rohan Kulkarni');
  assert.notEqual(snapshot.activeInnings.currentBowler.name, 'Arjun Nair');
  assert.equal(snapshot.previousOver.runs, 6);
});

test('innings transition sets target and completes match on successful chase', async () => {
  const harness = await createTestHarness({ maxOvers: 1 });
  try {
    // 6 legal dot-or-four balls = 1st innings complete (1 over match)
    for (let i = 0; i < 6; i++) {
      await harness.simulator.step({
        forcedOutcome: { runs: i === 0 ? 4 : 1, extras: 0, extraType: null, wicket: false },
        ignorePause: true,
      });
    }

    const afterInn1 = await harness.matchService.getMatchDetail('demo');
    assert.equal(afterInn1.match.status, 'INNINGS_BREAK');
    assert.equal(afterInn1.match.target, 10);

    // Chase target (10 runs) with two sixes
    await harness.simulator.step({
      forcedOutcome: { runs: 6, extras: 0, extraType: null, wicket: false },
      ignorePause: true,
    });
    await harness.simulator.step({
      forcedOutcome: { runs: 6, extras: 0, extraType: null, wicket: false },
      ignorePause: true,
    });

    const afterMatch = await harness.matchService.getMatchDetail('demo');
    assert.equal(afterMatch.match.status, 'COMPLETED');
    assert.equal(afterMatch.match.winner, 'Bengaluru Strikers');
    assert.match(afterMatch.match.statusText, /won by 10 wickets/);
  } finally {
    await harness.close();
  }
});
