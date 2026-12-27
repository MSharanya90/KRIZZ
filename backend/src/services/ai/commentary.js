import { generateCompletion } from './client.js';
import { COMMENTARY_SYSTEM_PROMPT } from './prompts.js';

const DOT_LINES = [
  (b, bw) => `${bw} hits a tight length; ${b} defends solidly back down the pitch.`,
  (b, bw) => `No run. ${b} plays with soft hands toward point off ${bw}.`,
  (b, bw) => `Good discipline from ${bw}, beating the bat outside off. Dot ball.`,
  (b, bw) => `${b} taps it gently to mid-on, no single on offer.`,
];

const SINGLE_LINES = [
  (b, bw) => `${b} works ${bw} into the gap at mid-wicket for a quick single.`,
  (b, bw) => `Pushed down to long-on for one, rotating the strike smoothly.`,
  (b, bw) => `Dabbed behind square off ${bw} for a comfortable single.`,
];

const DOUBLE_LINES = [
  (b, bw) => `${b} tucks ${bw} into the deep square pocket and comes back for two.`,
  (b, bw) => `Well-placed drive through extra cover; easy brace for ${b}.`,
];

const THREE_LINES = [
  (b, bw) => `${b} pierces the infield off ${bw} and sprints three before the relay arrives.`,
];

const FOUR_LINES = [
  (b, bw) => `FOUR! ${b} leans into the drive and threads it cleanly through the covers off ${bw}.`,
  (b, bw) => `FOUR! Too short from ${bw} and ${b} pulls crisply in front of square.`,
  (b, bw) => `FOUR! Punched off the back foot past point by ${b}.`,
];

const SIX_LINES = [
  (b, bw) => `SIX! ${b} steps out and launches ${bw} clean over long-on.`,
  (b, bw) => `SIX! Picked up off the pads by ${b} and deposited deep into the stands.`,
  (b, bw) => `SIX! Full and punished — ${b} clears the straight boundary with ease.`,
];

const WICKET_LINES = {
  bowled: (b, bw) => `OUT! Bowled! ${bw} sneaks one through the gate and knocks back ${b}'s stumps.`,
  caught: (b, bw) => `OUT! Caught! ${b} miscues ${bw} high into the night sky and has to walk back.`,
  lbw: (b, bw) => `OUT! LBW! ${bw} pins ${b} right in front of middle stump — umpire raises the finger.`,
  'run out': (b) => `OUT! Run out! A sharp direct hit catches ${b} well short of the crease.`,
};

function pick(list, seed) {
  return list[Math.abs(seed) % list.length];
}

/**
 * Generates immediate deterministic fallback commentary so score updates
 * and WebSocket fan-out never wait on an external AI provider.
 */
export function buildFallbackCommentary(event) {
  const seed = (event.seq || 0) + (event.over || 0) * 7 + (event.ball || 0) * 3;
  const batter = event.batter || 'The batter';
  const bowler = event.bowler || 'The bowler';

  if (event.wicket) {
    const fn = WICKET_LINES[event.wicketType] || WICKET_LINES.caught;
    return fn(batter, bowler);
  }
  if (event.extraType === 'wide') {
    return event.extras > 1
      ? `Wide ball plus extra runs — ${event.extras} extras gifted by ${bowler}.`
      : `Wide! ${bowler} drifts down the leg side; extra run to the total.`;
  }
  if (event.extraType === 'no-ball') {
    return event.runs > 0
      ? `No-ball! ${bowler} oversteps and ${batter} puts it away for ${event.runs}.`
      : `No-ball! ${bowler} oversteps the popping crease. Free hit coming up.`;
  }
  if (event.extraType === 'bye') {
    return `${event.extras} bye${event.extras === 1 ? '' : 's'} taken past the keeper.`;
  }
  if (event.extraType === 'leg-bye') {
    return `${event.extras} leg-bye${event.extras === 1 ? '' : 's'} deflected off the pads.`;
  }

  switch (event.runs) {
    case 0:
      return pick(DOT_LINES, seed)(batter, bowler);
    case 1:
      return pick(SINGLE_LINES, seed)(batter, bowler);
    case 2:
      return pick(DOUBLE_LINES, seed)(batter, bowler);
    case 3:
      return pick(THREE_LINES, seed)(batter, bowler);
    case 4:
      return pick(FOUR_LINES, seed)(batter, bowler);
    case 6:
      return pick(SIX_LINES, seed)(batter, bowler);
    default:
      return `${batter} takes ${event.runs} off ${bowler}.`;
  }
}

/**
 * Generates an optional AI-polished commentary line asynchronously.
 * Returns null if the AI provider is unconfigured, times out, or fails.
 */
export async function generateAICommentary(event) {
  const factPayload = {
    over: event.over,
    ball: event.ball,
    batter: event.batter,
    bowler: event.bowler,
    runs: event.runs,
    extras: event.extras,
    extraType: event.extraType || 'none',
    wicket: event.wicket,
    wicketType: event.wicketType || null,
  };

  const line = await generateCompletion({
    systemPrompt: COMMENTARY_SYSTEM_PROMPT,
    userPrompt: JSON.stringify(factPayload),
    temperature: 0.4,
    maxTokens: 60,
  });

  if (!line) return null;
  const cleaned = line.replace(/^["']|["']$/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 200) return null;
  return cleaned;
}
