# Krikbuzz Live — Architecture

This document explains the engineering decisions behind **Krikbuzz Live**, from database invariants and real-time sequencing to AI isolation and horizontal scaling.

## 1. System Architecture

```mermaid
flowchart LR
    Client["React SPA (Vercel)"] -->|REST /api/*| API["Express API (Node.js)"]
    Client -->|Socket.IO /ws?matchId&since| WS["Socket.IO Server"]
    API --> Services["Domain Services"]
    Sim["Ball Simulator (3s loop)"] --> Services
    Services --> Store["Repository Layer (Prisma ORM)"]
    Store --> PG[("PostgreSQL")]
    Services -->|Async fire-and-forget| AI["AI Service (Gemini / Groq + Fallback)"]
    AI -->|commentary_update| WS
    WS <--> Redis[("Redis Pub/Sub Adapter")]
```

### Key Separation of Concerns

- **Pure domain layer (`backend/src/domain/`)**: Cricket rules (`cricketRules.js`), innings/scorecard derivation (`matchState.js`), and prediction scoring (`predictions`/helpers) contain zero I/O so they are fast, deterministic, and directly testable.
- **Repository layer (`backend/src/repositories/`)**: Isolates Prisma PostgreSQL queries behind a stable contract (`prismaStore.js`). A matching `memoryStore.js` supports fast automated tests without mutating a shared database.
- **Independent real-time fan-out**: The simulator persists a delivery and broadcasts it over WebSockets **before** invoking any LLM. AI commentary enrichment runs asynchronously afterwards.

## 2. Database Relationships

```mermaid
erDiagram
    User ||--o{ Prediction : submits
    User ||--o{ ChatMessage : posts
    User ||--o{ LeaderboardEntry : ranks
    Match ||--o{ Ball : contains
    Match ||--o{ Prediction : receives
    Match ||--o{ ChatMessage : hosts
    Match ||--o{ LeaderboardEntry : tracks
```

### Integrity & Indexing Highlights

- `balls`: `@@unique([matchId, seq])` enforces gap-free, unique delivery ordering per match; index on `[matchId, innings, over]` speeds over-run aggregation and settlement.
- `matches.last_seq`: Updated atomically inside the same Prisma transaction as `ball.create`, serializing concurrent writers for a match.
- `predictions`: `@@unique([userId, matchId, innings, over])` guarantees one prediction per user, match, innings, and over even under duplicate concurrent HTTP requests (`P2002` maps to HTTP `409`).
- `leaderboard_entries`: Derived summary table updated transactionally whenever predictions settle, indexed on `[matchId, total_points DESC, correct_predictions DESC]` so leaderboard reads are O(log n) rather than aggregating the full predictions table on every request.
- `chat_messages`: Indexed on `[matchId, created_at]` for fast tail reads when loading Fan Zone history.

## 3. Ball Simulation Lifecycle

1. Every `SIMULATOR_INTERVAL_MS` (default `3000ms`), `simulator.step()` guards against overlapping ticks with an `inFlight` lock.
2. Reads the current match and persisted deliveries to reconstruct authoritative state (`striker`, `nonStriker`, `currentBowler`, `legalBalls`, `target`, `status`).
3. Selects a realistic delivery outcome (dot, 1, 2, 3, 4, 6, wicket, wide, no-ball, bye, leg-bye).
4. Computes whether the delivery is legal (`wide` and `no-ball` do **not** advance the legal ball count).
5. Builds deterministic fallback commentary synchronously.
6. Computes post-ball match status (`LIVE`, `INNINGS_BREAK` with target, or `COMPLETED` with winner/margin).
7. Persists the ball and updated match row atomically inside a single database transaction that assigns `seq = match.lastSeq + 1`.
8. Broadcasts the `ball` event immediately to all subscribed WebSocket clients.
9. If the delivery completed an over (or ended the innings mid-over), settles all pending predictions for `(matchId, innings, over)` transactionally and emits `leaderboard_update`.
10. Fires `enhanceCommentaryAsync()` without awaiting; when the LLM responds, updates the DB row and emits `commentary_update` `{ seq, matchId, commentary }`.

All displayed statistics (team totals, overs, run rate, required run rate, batter strike rates, bowler economies, recent overs) are derived strictly from stored `Ball` rows.

## 4. Sequence Number Management

Every delivery receives a monotonically increasing integer `seq` scoped to its `matchId`.

- Inside `prismaStore.appendBall()`, a single transaction performs `UPDATE matches SET last_seq = last_seq + 1` (acquiring a row lock in PostgreSQL) and inserts the `Ball` row with that exact `seq`.
- Because `seq` is committed **before** broadcast, a client reading `GET /api/matches/:id/balls?since=X` or connecting to `/ws?since=X` can never observe a phantom sequence number.
- The frontend tracks `lastSeqRef` and `seenSeqRef` (a `Set` of delivered sequence numbers) so any duplicate delivery during reconnect is safely ignored and out-of-order packets are sorted ascending.

## 5. WebSocket Connection & Reconnection Protocol

Mounted at path `/ws`, accepting `matchId` and `since` query parameters (plus optional JWT in `auth.token`).

```mermaid
sequenceDiagram
    participant C as Client
    participant WS as Socket.IO Server
    participant DB as PostgreSQL

    C->>WS: connect /ws?matchId=demo&since=4
    WS->>WS: Join room match:demo (syncing=true, buffer=[])
    WS->>DB: SELECT balls WHERE match_id='demo' AND seq > 4 ORDER BY seq ASC
    Note over WS: Any live ball #7 arriving now is pushed to buffer[]
    DB-->>WS: [ball #5, ball #6]
    WS-->>C: emit ball #5, ball #6 (lastSeq=6)
    WS->>WS: Sort buffer[], emit items with seq > lastSeq (#7)
    WS-->>C: emit ball #7, sync_complete (lastSeq=7)
    WS->>WS: syncing=false (live pass-through enabled)
```

This per-socket **syncing buffer** eliminates the classic replay/live race condition where a ball emitted during an in-flight DB query could either be missed or arrive before older replayed balls.

## 6. Prediction Lifecycle

1. **Open Window**: `getOpenPredictionTarget()` returns the current over if `0` legal balls have been bowled in it, otherwise `currentOver + 1`.
2. **Locking**: `POST /api/matches/:id/predictions` checks `isPredictionOpen()` and rejects predictions with HTTP `409` if the match has ended, the innings finished, or the over's first delivery has already been bowled.
3. **Uniqueness**: Enforced both in application logic and via PostgreSQL unique constraint `(user_id, match_id, innings, over)`.
4. **Settlement**: When the 6th legal ball of an over is persisted (or the innings ends mid-over), total runs for that `(innings, over)` (including extras) are summed and scored:
   - Exact bucket match (`0-5`, `6-10`, `11+`): **10 points**
   - Adjacent bucket (distance 1): **3 points**
   - Distance 2: **0 points**
5. **Leaderboard Broadcast**: Updating `Prediction` rows and upserting `LeaderboardEntry` rows happens in one transaction, followed by a `leaderboard_update` WebSocket broadcast.

## 7. AI Integration

All AI logic lives in dedicated modules under `backend/src/services/ai/`:

- `client.js`: Provider-agnostic wrapper supporting Gemini and Groq with strict request timeouts (`AI_TIMEOUT_MS`) and graceful `null` returns on error.
- `prompts.js`: Isolated system prompts enforcing strict factual grounding.
- `commentary.js`: Synchronous deterministic fallback (`buildFallbackCommentary`) + async LLM polish (`generateAICommentary`).
- `moderation.js`: Local pattern/spam filter + optional LLM classifier; blocks abusive chat with HTTP `422` before persistence or broadcast.
- `askMatch.js`: Builds a structured JSON context exclusively from persisted match data (`buildMatchFactContext`), sends it to the LLM with explicit anti-hallucination instructions, and falls back to a deterministic grounded Q&A resolver (`answerFromContext`). Unsupported questions explicitly reply: *"The current match data does not contain that information."*

## 8. Scaling to 100,000 Concurrent Users

The current single-service design scales cleanly to a high-concurrency fan platform with targeted infrastructure upgrades:

1. **Dedicated Simulator / Writer Worker**: Extract the ball simulator out of the HTTP API nodes into a single leader-elected worker (using a PostgreSQL advisory lock or Redis Redlock) so horizontal API scaling never duplicates deliveries.
2. **Multi-Node WebSocket Fan-Out**: Enable the already-integrated `@socket.io/redis-adapter` backed by a managed Redis cluster (or Redis Streams / NATS) so any API/WS node can broadcast deliveries across all connected sockets. Terminate TLS at a load balancer supporting sticky sessions or pure WebSocket upgrades.
3. **Read-Through Caching for Snapshots & Replays**: Cache recent balls (`seq` tail) and computed match snapshots in Redis so 100k simultaneous reconnects (e.g., after a wicket or network blip) read from memory instead of PostgreSQL. Add exponential backoff with jitter on client reconnects to avoid thundering herds.
4. **PostgreSQL Read Replicas & Connection Pooling**: Place PgBouncer in front of PostgreSQL, direct `GET /matches`, `/balls`, and `/leaderboard` queries to read replicas, and reserve the primary strictly for ball appends, auth, predictions, and chat writes.
5. **Distributed Rate Limiting**: Swap the in-memory `createChatRateLimiter` sliding window for a Redis Lua script / sorted-set limiter so the 5-messages-per-10s limit is enforced globally across all nodes.
6. **Edge Caching for Static Assets & Public Feeds**: Serve the React SPA from a CDN (Vercel) and cache public endpoints like `GET /api/matches` with short `Cache-Control` / `s-maxage=1` headers.
7. **Asynchronous AI Queue**: Move commentary enhancement and high-volume chat moderation onto a bounded worker queue with circuit breakers so LLM provider latency or outages never consume Node.js event loop capacity or memory.
