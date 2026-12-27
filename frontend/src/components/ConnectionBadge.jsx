export default function ConnectionBadge({ state = 'reconnecting' }) {
  const labels = {
    connected: 'Live Sync',
    reconnecting: 'Syncing...',
    disconnected: 'Offline',
  };
  return (
    <span className={`conn-badge ${state}`} title={`WebSocket status: ${labels[state] || state}`}>
      <span className="conn-dot" aria-hidden="true" />
      <span>{labels[state] || state}</span>
    </span>
  );
}
