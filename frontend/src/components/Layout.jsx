import { Outlet } from 'react-router-dom';
import Navbar from './Navbar.jsx';
import BottomNav from './BottomNav.jsx';

export default function Layout() {
  return (
    <div className="app-shell">
      <Navbar />
      <main className="main-content">
        <Outlet />
      </main>
      <footer className="app-footer">
        <div className="app-footer-inner">
          <span>Krikbuzz Live · Real-time cricket match centre</span>
          <span className="mono">Live WebSocket feed · /ws</span>
        </div>
      </footer>
      <BottomNav />
    </div>
  );
}
