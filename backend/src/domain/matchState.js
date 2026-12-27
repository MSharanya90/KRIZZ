import {
  formatOvers,
  calculateRunRate,
  calculateRequiredRunRate,
  calculateStrikeRate,
  calculateEconomy,
  getNextDeliverySlot,
  shouldRotateStrike,
} from './cricketRules.js';

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];

export function bucketForRuns(runs) {
  const value = Math.max(0, Number(runs) || 0);
  if (value <= 5) return '0-5';
  if (value <= 10) return '6-10';
  return '11+';
}

export function isValidBucket(bucket) {
  return PREDICTION_BUCKETS.includes(bucket);
}

/**
 * Scores a prediction against the actual total runs scored in the over.
 * - Exact bucket match: 10 points
 * - Adjacent bucket match: 3 points
 * - Otherwise: 0 points
 */
export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = bucketForRuns(actualRuns);
  const predictedIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actualBucket);

  if (predictedIdx === -1) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket}`);
  }

  const distance = Math.abs(predictedIdx - actualIdx);
  if (distance === 0) return { points: 10, outcome: 'EXACT', actualBucket };
  if (distance === 1) return { points: 3, outcome: 'ADJACENT', actualBucket };
  return { points: 0, outcome: 'MISS', actualBucket };
}

/**
 * Checks whether a prediction for (innings, over) is still open.
 * Predictions close the moment the over starts (i.e. first delivery of that over is bowled)
 * or once the match moves past that innings.
 */
export function isPredictionOpen({ matchStatus, currentInnings, currentLegalBalls, innings, over }) {
  if (matchStatus === 'COMPLETED') {
    return { open: false, reason: 'This match has already ended.' };
  }
  if (innings < currentInnings) {
    return { open: false, reason: `Innings ${innings} has already finished.` };
  }
  if (innings === currentInnings) {
    const nextSlot = getNextDeliverySlot(currentLegalBalls);
    if (over < nextSlot.over) {
      return { open: false, reason: `Over ${over} has already been bowled.` };
    }
    if (over === nextSlot.over && currentLegalBalls % 6 > 0) {
      return { open: false, reason: `Over ${over} has already started. Predictions are locked.` };
    }
  }
  return { open: true, reason: null };
}

/**
 * Determines the default upcoming over open for prediction.
 */
export function getOpenPredictionTarget({ matchStatus, maxOvers, currentInnings, currentLegalBalls }) {
  if (matchStatus === 'COMPLETED') return null;

  if (matchStatus === 'INNINGS_BREAK') {
    return { innings: 2, over: 1 };
  }

  const { over: currentOver } = getNextDeliverySlot(currentLegalBalls);
  const ballsIntoOver = currentLegalBalls % 6;

  // If current over hasn't started yet (0 legal balls bowled), it is still open.
  const targetOver = ballsIntoOver === 0 ? currentOver : currentOver + 1;

  if (targetOver > maxOvers) {
    if (currentInnings === 1) {
      return { innings: 2, over: 1 };
    }
    return null;
  }

  return { innings: currentInnings, over: targetOver };
}

export function buildMatchSnapshot(match, balls = []) {
  // Re-export helper so callers can use matchState.js as single import
  return {
    matchId: match.id,
    ballsCount: balls.length,
    ...summarizeOversAndRotation({ balls, match }),
  };
}

function summarizeOversAndRotation({ balls, match }) {
  const maxOvers = match.maxOvers || 20;
  const roster = match.roster || {};
  const innings1Balls = balls.filter((b) => b.innings === 1);
  const innings2Balls = balls.filter((b) => b.innings === 2);

  const team1Name = match.teamA;
  const team2Name = match.teamB;

  const inn1 = computeInningsSummary(innings1Balls, team1Name, team2Name, roster, null, maxOvers);
  const target = inn1.complete ? inn1.runs + 1 : match.target || null;
  const inn2 = computeInningsSummary(innings2Balls, team2Name, team1Name, roster, target, maxOvers);

  const activeInningsNumber = match.status === 'INNINGS_BREAK' ? 2 : match.currentInnings || (inn1.complete ? 2 : 1);
  const activeInnings = activeInningsNumber === 2 ? inn2 : inn1;

  const lastSeq = balls.length > 0 ? balls[balls.length - 1].seq : match.lastSeq || 0;
  const lastSixBalls = activeInningsBallsForDisplay(
    activeInningsNumber === 2 ? innings2Balls : innings1Balls
  );

  // Previous completed over stats (useful for Ask the Match and UI)
  const completedOverSummaries = computeOverSummaries(
    activeInningsNumber === 2 ? innings2Balls : innings1Balls
  );
  const previousOver =
    completedOverSummaries.length > 0
      ? completedOverSummaries[completedOverSummaries.length - 1]
      : null;

  const openPredictionTarget = getOpenPredictionTarget({
    matchStatus: match.status,
    maxOvers,
    currentInnings: activeInningsNumber,
    currentLegalBalls: activeInnings.legalBalls,
  });

  // Compute match status message accurately from real scores
  let statusText = match.statusText || '';
  if (match.status === 'LIVE') {
    if (activeInningsNumber === 2 && target) {
      const needed = Math.max(0, target - inn2.runs);
      const ballsLeft = Math.max(0, maxOvers * 6 - inn2.legalBalls);
      statusText = `${team2Name} need ${needed} run${needed === 1 ? '' : 's'} from ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'}`;
    } else if (inn1.legalBalls === 0 && inn1.runs === 0) {
      statusText = match.toss || `${team1Name} batting first`;
    } else {
      statusText = `${team1Name} batting · CRR ${inn1.runRate.toFixed(2)}`;
    }
  } else if (match.status === 'INNINGS_BREAK') {
    statusText = `Innings break · ${team2Name} need ${target} to win`;
  } else if (match.status === 'COMPLETED' && match.winner) {
    statusText = match.statusText || `${match.winner} won`;
  }

  return {
    lastSeq,
    currentInnings: activeInningsNumber,
    battingTeam: activeInningsNumber === 2 ? team2Name : team1Name,
    bowlingTeam: activeInningsNumber === 2 ? team1Name : team2Name,
    target,
    statusText,
    openPredictionTarget,
    innings: [inn1, inn2],
    activeInnings,
    lastSixBalls,
    previousOver,
    recentOvers: completedOverSummaries.slice(-5).reverse(),
  };
}

function activeInningsBallsForDisplay(inningsBalls) {
  return inningsBalls.slice(-6).map((b) => ({
    seq: b.seq,
    innings: b.innings,
    over: b.over,
    ball: b.ball,
    legal: b.legal,
    runs: b.runs,
    extras: b.extras,
    extraType: b.extraType,
    totalRuns: b.totalRuns,
    wicket: b.wicket,
    wicketType: b.wicketType,
    batter: b.batter,
    bowler: b.bowler,
    commentary: b.commentary,
  }));
}

export function computeOverSummaries(inningsBalls) {
  const byOver = new Map();
  for (const ball of inningsBalls) {
    if (!byOver.has(ball.over)) {
      byOver.set(ball.over, {
        over: ball.over,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        bowler: ball.bowler,
        deliveries: [],
      });
    }
    const summary = byOver.get(ball.over);
    summary.runs += ball.totalRuns ?? ball.runs + (ball.extras || 0);
    if (ball.wicket) summary.wickets += 1;
    if (ball.legal) summary.legalBalls += 1;
    summary.bowler = ball.bowler;
    summary.deliveries.push(ball);
  }

  return Array.from(byOver.values())
    .sort((a, b) => a.over - b.over)
    .map((o) => ({
      over: o.over,
      runs: o.runs,
      wickets: o.wickets,
      legalBalls: o.legalBalls,
      complete: o.legalBalls >= 6,
      bowler: o.bowler,
    }));
}

export function computeInningsSummary(inningsBalls, battingTeam, bowlingTeam, roster, target, maxOvers) {
  const battingRoster = roster?.[battingTeam]?.batters || [];
  const bowlingRoster = roster?.[bowlingTeam]?.bowlers || [];

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;

  const batterStats = new Map();
  const bowlerStats = new Map();
  const dismissedSet = new Set();

  const ensureBatter = (name) => {
    if (!batterStats.has(name)) {
      batterStats.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        dismissalText: 'not out',
      });
    }
    return batterStats.get(name);
  };

  const ensureBowler = (name) => {
    if (!bowlerStats.has(name)) {
      bowlerStats.set(name, {
        name,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
      });
    }
    return bowlerStats.get(name);
  };

  let striker = battingRoster[0] || 'Batter 1';
  let nonStriker = battingRoster[1] || 'Batter 2';
  let nextBatterIdx = 2;
  let currentBowler = bowlingRoster[0] || 'Bowler 1';
  let lastBowler = null;

  for (const ball of inningsBalls) {
    const batName = ball.batter || striker;
    const nonStrikeName = ball.nonStriker || nonStriker;
    const bowlName = ball.bowler || currentBowler;

    striker = batName;
    nonStriker = nonStrikeName;
    currentBowler = bowlName;

    const bStat = ensureBatter(batName);
    ensureBatter(nonStrikeName);
    const bwStat = ensureBowler(bowlName);

    const ballTotal = ball.totalRuns ?? ball.runs + (ball.extras || 0);
    runs += ballTotal;
    extras += ball.extras || 0;

    // Batter runs & balls faced
    if (ball.extraType !== 'wide') {
      bStat.balls += 1;
    }
    bStat.runs += ball.runs || 0;
    if (ball.runs === 4) bStat.fours += 1;
    if (ball.runs === 6) bStat.sixes += 1;

    // Bowler stats (byes & leg-byes do not count against bowler)
    const chargedToBowler =
      ball.extraType === 'bye' || ball.extraType === 'leg-bye' ? 0 : ballTotal;
    bwStat.runs += chargedToBowler;
    if (ball.extraType === 'wide') bwStat.wides += 1;
    if (ball.extraType === 'no-ball') bwStat.noBalls += 1;

    if (ball.legal) {
      legalBalls += 1;
      bwStat.legalBalls += 1;
    }

    const isOverComplete = ball.legal && legalBalls % 6 === 0;

    if (ball.wicket) {
      wickets += 1;
      const outName = ball.dismissedBatter || batName;
      const outStat = ensureBatter(outName);
      outStat.out = true;
      outStat.dismissalText =
        ball.wicketType === 'run out'
          ? 'run out'
          : `${ball.wicketType || 'out'} b ${bowlName}`;
      dismissedSet.add(outName);

      if (ball.wicketType !== 'run out') {
        bwStat.wickets += 1;
      }

      if (wickets < 10) {
        const replacement =
          battingRoster.find((name) => !dismissedSet.has(name) && name !== striker && name !== nonStriker) ||
          battingRoster[nextBatterIdx] ||
          `Batter ${wickets + 2}`;
        nextBatterIdx = Math.max(nextBatterIdx + 1, wickets + 2);
        if (outName === nonStriker) {
          nonStriker = replacement;
        } else {
          striker = replacement;
        }
        ensureBatter(replacement);
      }
    }

    if (shouldRotateStrike({ ...ball, isOverComplete })) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    if (isOverComplete) {
      lastBowler = bowlName;
      if (bowlingRoster.length > 0) {
        const overNum = Math.floor(legalBalls / 6);
        let candidate = bowlingRoster[overNum % bowlingRoster.length];
        if (candidate === lastBowler && bowlingRoster.length > 1) {
          candidate = bowlingRoster[(overNum + 1) % bowlingRoster.length];
        }
        currentBowler = candidate;
      }
    }
  }

  // Ensure current crease batters appear in stats even at 0/0
  if (inningsBalls.length === 0 && battingRoster.length >= 2) {
    ensureBatter(striker);
    ensureBatter(nonStriker);
  }
  if (inningsBalls.length === 0 && bowlingRoster.length >= 1) {
    ensureBowler(currentBowler);
  }

  const battingCard = Array.from(batterStats.values()).map((b) => ({
    ...b,
    strikeRate: calculateStrikeRate(b.runs, b.balls),
    onStrike: b.name === striker && !b.out,
  }));

  const bowlingCard = Array.from(bowlerStats.values()).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: calculateEconomy(bw.runs, bw.legalBalls),
  }));

  const runRate = calculateRunRate(runs, legalBalls);
  const requiredRunRate = target
    ? calculateRequiredRunRate(target, runs, legalBalls, maxOvers)
    : null;
  const complete =
    wickets >= 10 || legalBalls >= maxOvers * 6 || Boolean(target && runs >= target);

  return {
    team: battingTeam,
    bowlingTeam,
    short: roster?.[battingTeam]?.short || battingTeam.slice(0, 3).toUpperCase(),
    runs,
    wickets,
    extras,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate,
    requiredRunRate,
    target,
    complete,
    striker: batterStats.get(striker)
      ? {
          ...batterStats.get(striker),
          strikeRate: calculateStrikeRate(
            batterStats.get(striker).runs,
            batterStats.get(striker).balls
          ),
        }
      : { name: striker, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0 },
    nonStriker: batterStats.get(nonStriker)
      ? {
          ...batterStats.get(nonStriker),
          strikeRate: calculateStrikeRate(
            batterStats.get(nonStriker).runs,
            batterStats.get(nonStriker).balls
          ),
        }
      : { name: nonStriker, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0 },
    currentBowler: bowlerStats.get(currentBowler)
      ? {
          ...bowlerStats.get(currentBowler),
          overs: formatOvers(bowlerStats.get(currentBowler).legalBalls),
          economy: calculateEconomy(
            bowlerStats.get(currentBowler).runs,
            bowlerStats.get(currentBowler).legalBalls
          ),
        }
      : { name: currentBowler, legalBalls: 0, overs: '0.0', runs: 0, wickets: 0, economy: 0 },
    lastBowler,
    battingCard,
    bowlingCard,
    nextBatterIdx,
  };
}
