export function LoadingState({ message = 'Loading match data...' }) {
  return (
    <div className="panel">
      <div className="state-box" role="status" aria-live="polite">
        <strong>Loading</strong>
        <span>{message}</span>
      </div>
    </div>
  );
}

export function ErrorState({ title = 'Unable to load', message, onRetry }) {
  return (
    <div className="panel">
      <div className="state-box" role="alert">
        <strong>{title}</strong>
        <p style={{ marginBottom: onRetry ? 12 : 0 }}>{message}</p>
        {onRetry && (
          <button type="button" className="btn btn-sm" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ title, message, action }) {
  return (
    <div className="state-box">
      <strong>{title}</strong>
      <p style={{ marginBottom: action ? 12 : 0 }}>{message}</p>
      {action}
    </div>
  );
}
