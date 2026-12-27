import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { apiClient, extractErrorMessage } from '../services/api.js';
import { createMatchSocket } from '../services/socket.js';

const MatchContext = createContext(null);

export function MatchProvider({ matchId = 'demo', children }) {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [connectionState, setConnectionState] = useState('reconnecting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastSettledEvent, setLastSettledEvent] = useState(null);

  const lastSeqRef = useRef(0);
  const seenSeqRef = useRef(new Set());

  const loadSnapshot = useCallback(async () => {
    setError(null);
    try {
      const [detail, board, chat] = await Promise.all([
        apiClient.getMatch(matchId),
        apiClient.getLeaderboard(matchId),
        apiClient.getChat(matchId),
      ]);

      setMatch(detail.match);
      const initialBalls = detail.balls || [];
      setBalls(initialBalls);
      seenSeqRef.current = new Set(initialBalls.map((b) => b.seq));
      lastSeqRef.current =
        initialBalls.length > 0 ? initialBalls[initialBalls.length - 1].seq : detail.match.lastSeq || 0;
      setLeaderboard(board.leaderboard || []);
      setChatMessages(chat.messages || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load match data.'));
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  const refreshMatchState = useCallback(async () => {
    try {
      const detail = await apiClient.getMatch(matchId);
      setMatch(detail.match);
      if (detail.balls) {
        setBalls(detail.balls);
        seenSeqRef.current = new Set(detail.balls.map((b) => b.seq));
        lastSeqRef.current =
          detail.balls.length > 0
            ? detail.balls[detail.balls.length - 1].seq
            : detail.match.lastSeq || 0;
      }
    } catch {
      // Keep last known snapshot on transient refresh failure
    }
  }, [matchId]);

  useEffect(() => {
    setLoading(true);
    void loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    const socket = createMatchSocket({
      matchId,
      getSince: () => lastSeqRef.current,
    });

    socket.on('connect', () => {
      setConnectionState('connected');
      socket.emit('subscribe', { matchId, since: lastSeqRef.current });
    });

    socket.on('disconnect', () => {
      setConnectionState('disconnected');
    });

    socket.io.on('reconnect_attempt', () => {
      setConnectionState('reconnecting');
    });

    socket.on('connect_error', () => {
      setConnectionState('reconnecting');
    });

    socket.on('ball', (event) => {
      if (!event || event.matchId !== matchId) return;
      if (seenSeqRef.current.has(event.seq)) return;

      seenSeqRef.current.add(event.seq);
      if (event.seq > lastSeqRef.current) {
        lastSeqRef.current = event.seq;
      }

      setBalls((prev) => {
        const next = [...prev, event];
        next.sort((a, b) => a.seq - b.seq);
        return next;
      });

      // Immediately update scoreboard metrics from the live ball event
      setMatch((prev) => {
        if (!prev) return prev;
        const activeIdx = (event.innings || prev.currentInnings) - 1;
        const updatedInnings = [...(prev.innings || [])];
        if (updatedInnings[activeIdx] && event.score !== undefined) {
          updatedInnings[activeIdx] = {
            ...updatedInnings[activeIdx],
            runs: event.score,
            wickets: event.wickets,
            overs: event.overs,
            runRate: event.runRate,
            requiredRunRate: event.requiredRunRate ?? updatedInnings[activeIdx].requiredRunRate,
            striker: event.striker || updatedInnings[activeIdx].striker,
            nonStriker: event.nonStrikerStats || updatedInnings[activeIdx].nonStriker,
            currentBowler: event.currentBowlerStats || updatedInnings[activeIdx].currentBowler,
          };
        }

        const activeInningsObj = updatedInnings[activeIdx] || prev.activeInnings;
        const nextLastSix = [...(prev.lastSixBalls || []), event].slice(-6);

        return {
          ...prev,
          status: event.matchStatus || prev.status,
          statusText: event.statusText || prev.statusText,
          currentInnings: event.innings || prev.currentInnings,
          battingTeam: event.battingTeam || prev.battingTeam,
          bowlingTeam: event.bowlingTeam || prev.bowlingTeam,
          target: event.target ?? prev.target,
          lastSeq: Math.max(prev.lastSeq || 0, event.seq),
          openPredictionTarget: event.openPredictionTarget ?? prev.openPredictionTarget,
          innings: updatedInnings,
          activeInnings:
            event.score !== undefined
              ? {
                  ...activeInningsObj,
                  runs: event.score,
                  wickets: event.wickets,
                  overs: event.overs,
                  runRate: event.runRate,
                  requiredRunRate: event.requiredRunRate ?? activeInningsObj?.requiredRunRate,
                  striker: event.striker || activeInningsObj?.striker,
                  nonStriker: event.nonStrikerStats || activeInningsObj?.nonStriker,
                  currentBowler: event.currentBowlerStats || activeInningsObj?.currentBowler,
                }
              : activeInningsObj,
          lastSixBalls: nextLastSix,
        };
      });

      // Pull full scorecard when an over completes or innings changes so tables stay 100% exact
      if (event.legal && event.ball === 6) {
        void refreshMatchState();
      }
    });

    socket.on('commentary_update', (payload) => {
      if (!payload || payload.matchId !== matchId) return;
      setBalls((prev) =>
        prev.map((b) => (b.seq === payload.seq ? { ...b, commentary: payload.commentary, aiEnhanced: true } : b))
      );
    });

    socket.on('leaderboard_update', (payload) => {
      if (payload?.leaderboard) {
        setLeaderboard(payload.leaderboard);
      }
      setLastSettledEvent({ ...payload, receivedAt: Date.now() });
    });

    socket.on('chat_message', (message) => {
      if (!message || message.matchId !== matchId) return;
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) return prev;
        return [...prev.slice(-99), message];
      });
    });

    socket.on('match_status', (payload) => {
      if (!payload || payload.matchId !== matchId) return;
      if (payload.type === 'match_reset') {
        seenSeqRef.current = new Set();
        lastSeqRef.current = 0;
        setBalls([]);
        setLeaderboard([]);
      }
      void refreshMatchState();
    });

    socket.on('sync_complete', () => {
      void refreshMatchState();
    });

    return () => {
      socket.disconnect();
    };
  }, [matchId, refreshMatchState]);

  const appendChatMessageLocal = useCallback((message) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === message.id)) return prev;
      return [...prev.slice(-99), message];
    });
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const data = await apiClient.getLeaderboard(matchId);
      setLeaderboard(data.leaderboard || []);
    } catch {
      // Ignore transient errors
    }
  }, [matchId]);

  return (
    <MatchContext.Provider
      value={{
        matchId,
        match,
        balls,
        leaderboard,
        chatMessages,
        connectionState,
        loading,
        error,
        lastSettledEvent,
        reloadMatch: loadSnapshot,
        refreshMatchState,
        refreshLeaderboard,
        appendChatMessageLocal,
      }}
    >
      {children}
    </MatchContext.Provider>
  );
}

export function useMatch() {
  const ctx = useContext(MatchContext);
  if (!ctx) throw new Error('useMatch must be used inside MatchProvider');
  return ctx;
}
