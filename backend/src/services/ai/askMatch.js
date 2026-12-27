import { generateCompletion } from './client.js';
import { ASK_MATCH_SYSTEM_PROMPT } from './prompts.js';

const UNAVAILABLE_ANSWER =
  'The current match data does not contain that information.';

export function buildMatchFactContext(match, snapshot) {
  const active = snapshot.activeInnings;
  const inn1 = snapshot.innings[0];
  const inn2 = snapshot.innings[1];

  const allBatters = [...inn1.battingCard, ...inn2.battingCard];
  const topScorer =
    allBatters.length > 0
      ? [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
      : null;

  const activeTopScorer =
    active.battingCard.length > 0
      ? [...active.battingCard].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
      : null;

  const allBowlers = [...inn1.bowlingCard, ...inn2.bowlingCard];
  const topWicketTaker =
    allBowlers.length > 0
      ? [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
      : null;

  return {
    matchTitle: match.title,
    series: match.series,
    venue: match.venue,
    status: match.status,
    statusText: snapshot.statusText,
    toss: match.toss || null,
    currentInnings: snapshot.currentInnings,
    battingTeam: snapshot.battingTeam,
    bowlingTeam: snapshot.bowlingTeam,
    score: `${active.runs}/${active.wickets}`,
    runs: active.runs,
    wickets: active.wickets,
    overs: active.overs,
    runRate: active.runRate,
    target: snapshot.target,
    requiredRunRate: active.requiredRunRate,
    striker: active.striker,
    nonStriker: active.nonStriker,
    currentBowler: active.currentBowler,
    topScorerOverall: topScorer
      ? { name: topScorer.name, runs: topScorer.runs, balls: topScorer.balls }
      : null,
    topScorerCurrentInnings: activeTopScorer
      ? { name: activeTopScorer.name, runs: activeTopScorer.runs, balls: activeTopScorer.balls }
      : null,
    topWicketTaker: topWicketTaker
      ? { name: topWicketTaker.name, wickets: topWicketTaker.wickets, runs: topWicketTaker.runs }
      : null,
    previousOver: snapshot.previousOver,
    lastSixBallsCount: snapshot.lastSixBalls.length,
    totalDeliveriesRecorded: snapshot.lastSeq,
    winner: match.winner || null,
  };
}

/**
 * Deterministic, strictly grounded Q&A fallback over the stored match context.
 * Guarantees accurate answers even without an AI API key.
 */
export function answerFromContext(question, ctx) {
  const q = question.toLowerCase();

  if (ctx.totalDeliveriesRecorded === 0 && !/(toss|venue|where|playing|teams|status)/.test(q)) {
    return 'No deliveries have been bowled in this match yet, so live statistics are not available yet.';
  }

  // Explicitly refuse questions about unsupported external data
  if (/(weather|temperature|rain forecast|ticket|salary|net worth|career|world cup|ipl history|injury report|umpire name|crowd attendance|pitch report)/.test(q)) {
    return UNAVAILABLE_ANSWER;
  }

  if (/(top scorer|highest scorer|most runs|leading run)/.test(q)) {
    const top = ctx.topScorerOverall;
    if (!top) return UNAVAILABLE_ANSWER;
    return `${top.name} is the current top scorer with ${top.runs} run${top.runs === 1 ? '' : 's'} off ${top.balls} ball${top.balls === 1 ? '' : 's'}.`;
  }

  if (/(who is currently bowling|current bowler|who is bowling|bowling right now|bowler)/.test(q)) {
    if (!ctx.currentBowler?.name) return UNAVAILABLE_ANSWER;
    const bw = ctx.currentBowler;
    return `${bw.name} is currently bowling (${bw.wickets}/${bw.runs} in ${bw.overs} overs, economy ${bw.economy}).`;
  }

  if (/(who is batting|on strike|striker|crease|batters)/.test(q)) {
    if (!ctx.striker?.name) return UNAVAILABLE_ANSWER;
    return `${ctx.striker.name} (${ctx.striker.runs}* off ${ctx.striker.balls}) and ${ctx.nonStriker.name} (${ctx.nonStriker.runs}* off ${ctx.nonStriker.balls}) are currently at the crease.`;
  }

  if (/(previous over|last over|runs.*over|over.*runs)/.test(q)) {
    if (!ctx.previousOver) {
      return 'No complete over has been recorded in the current innings yet.';
    }
    const p = ctx.previousOver;
    return `Over ${p.over} (bowled by ${p.bowler}) produced ${p.runs} run${p.runs === 1 ? '' : 's'} and ${p.wickets} wicket${p.wickets === 1 ? '' : 's'}.`;
  }

  if (/(required run rate|rrr|needed|need to win|target|chase)/.test(q)) {
    if (!ctx.target) {
      return 'A target has not been set yet because the first innings is still in progress.';
    }
    const rrrText = ctx.requiredRunRate !== null ? ` Required run rate: ${ctx.requiredRunRate}.` : '';
    return `The target is ${ctx.target}.${rrrText} ${ctx.statusText}.`;
  }

  if (/(run rate|crr|scoring rate)/.test(q)) {
    return `The current run rate for ${ctx.battingTeam} is ${ctx.runRate} (${ctx.score} in ${ctx.overs} overs).`;
  }

  if (/(how many wickets|wickets fallen|wickets lost|wickets)/.test(q)) {
    return `${ctx.wickets} wicket${ctx.wickets === 1 ? '' : 's'} ha${ctx.wickets === 1 ? 's' : 've'} fallen in the current innings (${ctx.battingTeam}: ${ctx.score}).`;
  }

  if (/(most wickets|top wicket|best bowler|leading wicket)/.test(q)) {
    if (!ctx.topWicketTaker || ctx.topWicketTaker.wickets === 0) {
      return 'No bowler has taken a wicket yet in this match.';
    }
    const bw = ctx.topWicketTaker;
    return `${bw.name} leads the wickets with ${bw.wickets} wicket${bw.wickets === 1 ? '' : 's'} for ${bw.runs} run${bw.runs === 1 ? '' : 's'}.`;
  }

  if (/(score|total|overs)/.test(q)) {
    return `${ctx.battingTeam} are ${ctx.score} after ${ctx.overs} overs (CRR ${ctx.runRate}).`;
  }

  if (/(toss)/.test(q)) {
    return ctx.toss || UNAVAILABLE_ANSWER;
  }

  if (/(venue|stadium|where)/.test(q)) {
    return ctx.venue ? `This match is being played at ${ctx.venue}.` : UNAVAILABLE_ANSWER;
  }

  if (/(status|who is winning|winner|result)/.test(q)) {
    return ctx.statusText || UNAVAILABLE_ANSWER;
  }

  return UNAVAILABLE_ANSWER;
}

export async function askTheMatch(question, match, snapshot) {
  const context = buildMatchFactContext(match, snapshot);

  const aiAnswer = await generateCompletion({
    systemPrompt: ASK_MATCH_SYSTEM_PROMPT,
    userPrompt: `Match context (JSON):\n${JSON.stringify(context)}\n\nFan question: ${question}`,
    temperature: 0.1,
    maxTokens: 120,
  });

  if (aiAnswer) {
    return aiAnswer;
  }

  return answerFromContext(question, context);
}
