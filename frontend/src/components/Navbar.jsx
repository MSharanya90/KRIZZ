import { NavLink, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatch } from '../context/MatchContext.jsx';
import ConnectionBadge from './ConnectionBadge.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/match/demo', label: 'Live Match' },
  { to: '/predictions', label: 'Predictions' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/fan-zone', label: 'Fan Zone' },
  { to: '/profile', label: 'Profile' },
];

export default function Navbar() {
  const { user } = useAuth();
  const { connectionState } = useMatch();

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link to="/" className="brand" aria-label="Krikbuzz Live home">
          <span className="brand-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="8" />
              <path d="M7.5 6.5c2 3 2 8 0 11" />
              <path d="M16.5 6.5c-2 3-2 8 0 11" />
            </svg>
          </span>
          <span>
            Krikbuzz <span className="brand-live">Live</span>
          </span>
        </Link>

        <nav className="desktop-nav" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="topbar-right">
          <ConnectionBadge state={connectionState} />
          {user ? (
            <Link to="/profile" className="btn btn-sm">
              {user.name.split(' ')[0]}
            </Link>
          ) : (
            <Link to="/auth" className="btn btn-primary btn-sm">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
