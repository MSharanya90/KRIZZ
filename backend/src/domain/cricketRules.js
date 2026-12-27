/**
 * Pure cricket scoring and overs calculation utilities.
 * Zero I/O, fully deterministic and unit-tested.
 */

export function isLegalDelivery(extraType) {
  return extraType !== 'wide' && extraType !== 'no-ball';
}

export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.floor(Number(legalBalls) || 0));
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInOver = safeBalls % 6;
  return `${completedOvers}.${ballsInOver}`;
}

export function oversToFloat(legalBalls) {
  return Math.max(0, Number(legalBalls) || 0) / 6;
}

export function calculateRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calculateRequiredRunRate(target, currentRuns, legalBalls, maxOvers) {
  if (!target) return null;
  const remainingRuns = Math.max(0, target - currentRuns);
  if (remainingRuns === 0) return 0;
  const remainingBalls = Math.max(0, maxOvers * 6 - legalBalls);
  if (remainingBalls === 0) return null;
  return Number(((remainingRuns * 6) / remainingBalls).toFixed(2));
}

export function calculateStrikeRate(runs, ballsFaced) {
  if (!ballsFaced || ballsFaced <= 0) return 0;
  return Number(((runs * 100) / ballsFaced).toFixed(1));
}

export function calculateEconomy(runsConceded, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runsConceded * 6) / legalBalls).toFixed(2));
}

/**
 * Given the count of legal deliveries already bowled in the current innings,
 * returns the 1-based over number and 1-based ball label for the NEXT delivery.
 */
export function getNextDeliverySlot(legalBallsBefore) {
  const completedOvers = Math.floor(legalBallsBefore / 6);
  const ballsInCurrentOver = legalBallsBefore % 6;
  return {
    over: completedOvers + 1,
    ball: ballsInCurrentOver + 1,
  };
}

/**
 * Determines whether the striker and non-striker swap ends after a delivery.
 * - Odd bat runs (or odd bye/leg-bye runs) swap ends.
 * - Completing the 6th legal ball of an over swaps ends.
 * - Both happening together keeps the same batter on strike for the next over.
 */
export function shouldRotateStrike({ runs, extras, extraType, legal, isOverComplete }) {
  let physicalRuns = runs || 0;
  if (extraType === 'bye' || extraType === 'leg-bye') {
    physicalRuns += extras || 0;
  } else if (extraType === 'wide' || extraType === 'no-ball') {
    // Only additional runs run beyond the 1-run penalty count as physical crossing
    const extraRunTaken = Math.max(0, (extras || 0) - 1);
    physicalRuns += extraRunTaken;
  }
  const oddRun = physicalRuns % 2 === 1;
  const overSwap = Boolean(legal && isOverComplete);
  return oddRun !== overSwap;
}

/**
 * Returns the compact scorecard chip label for a delivery (e.g. "0", "4", "6", "W", "1wd", "2nb").
 */
export function formatBallBadge(ball) {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') {
    return ball.extras > 1 ? `${ball.extras}wd` : 'Wd';
  }
  if (ball.extraType === 'no-ball') {
    const total = (ball.runs || 0) + (ball.extras || 1);
    return total > 1 ? `${total}nb` : 'Nb';
  }
  if (ball.extraType === 'bye') return `${ball.extras}b`;
  if (ball.extraType === 'leg-bye') return `${ball.extras}lb`;
  return String(ball.runs ?? 0);
}
