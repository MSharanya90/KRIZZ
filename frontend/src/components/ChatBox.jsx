import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, extractErrorMessage } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatch } from '../context/MatchContext.jsx';
import { formatTime } from '../utils/format.js';
import { EmptyState } from './States.jsx';

export default function ChatBox() {
  const { user, isAuthenticated } = useAuth();
  const { matchId, chatMessages, appendChatMessageLocal } = useMatch();

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chatMessages.length]);

  async function handleSubmit(e) {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    setFeedback(null);
    setSending(true);
    try {
      const data = await apiClient.postChat(matchId, cleaned);
      appendChatMessageLocal(data.message);
      setText('');
    } catch (err) {
      const status = err?.response?.status;
      const msg = extractErrorMessage(err, 'Message could not be sent.');
      setFeedback({
        type: 'error',
        text:
          status === 422
            ? `Blocked by moderation: ${msg}`
            : status === 429
              ? msg
              : msg,
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="panel chat-panel" aria-label="Live fan chat">
      <div className="panel-header">
        <h2 className="panel-title">Live Match Chat</h2>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          5 msgs / 10s · AI moderated
        </span>
      </div>

      <div className="chat-messages" aria-live="polite">
        {chatMessages.length === 0 ? (
          <EmptyState
            title="Start the conversation"
            message="Share your take on the current over or bowling spell with other fans."
          />
        ) : (
          chatMessages.map((msg) => {
            const isOwn = user && msg.userId === user.id;
            return (
              <div key={msg.id} className={`chat-msg${isOwn ? ' is-own' : ''}`}>
                <div className="chat-msg-head">
                  <span className="chat-author">
                    {msg.userName} {isOwn ? '(you)' : ''}
                  </span>
                  <span className="chat-time">{formatTime(msg.createdAt)}</span>
                </div>
                <p className="chat-text">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-composer">
        {feedback && (
          <div className="alert alert-error" role="alert">
            {feedback.text}
          </div>
        )}

        {!isAuthenticated ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Sign in to join the live match conversation.
            </span>
            <Link to="/auth" className="btn btn-primary btn-sm">
              Sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="chat-input-row">
            <label htmlFor="fan-chat-input" className="sr-only">
              Chat message
            </label>
            <input
              id="fan-chat-input"
              className="input"
              type="text"
              placeholder="Write a message (max 280 chars)..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={280}
              disabled={sending}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={sending || !text.trim()}
            >
              {sending ? 'Sending...' : 'Send'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
