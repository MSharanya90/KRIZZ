export function formatBallBadge(ball) {
  if (!ball) return '';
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

export function getBallChipTone(ball) {
  if (!ball) return 'dot';
  if (ball.wicket) return 'wicket';
  if (ball.extraType) return 'extra';
  if (ball.runs === 6) return 'six';
  if (ball.runs === 4) return 'four';
  if (ball.runs === 0) return 'dot';
  return 'run';
}

export function formatOverBall(ball) {
  if (!ball) return '0.0';
  return `${Math.max(0, (ball.over || 1) - 1)}.${ball.ball || 1}`;
}

export function formatTime(iso) {
  if (!iso) return '';
  try {
    const date = new Date(iso);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function formatDateTime(iso) {
  if (!iso) return '';
  try {
    const date = new Date(iso);
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
