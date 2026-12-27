import { useMatch } from '../context/MatchContext.jsx';
import Scoreboard from '../components/Scoreboard.jsx';
import ChatBox from '../components/ChatBox.jsx';

export default function FanZonePage() {
  const { match } = useMatch();

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Fan Zone</h1>
          <p className="page-subtitle">
            Live match discussion for {match?.title || 'the current match'}.
          </p>
        </div>
      </div>

      {match && <Scoreboard match={match} compact />}

      <ChatBox />
    </div>
  );
}
