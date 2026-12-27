import { formatBallBadge, getBallChipTone } from '../utils/format.js';

export default function BallBadge({ ball }) {
  const tone = getBallChipTone(ball);
  const label = formatBallBadge(ball);
  return (
    <span className={`ball-chip ${tone}`} title={ball?.commentary || label}>
      {label}
    </span>
  );
}
