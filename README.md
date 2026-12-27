# Krikbuzz Live

A real-time, mobile-first cricket match centre where fans can follow live ball-by-ball commentary, predict upcoming overs, compete on a live leaderboard, join moderated fan chat, and ask grounded questions about the current match.

## Features

- **Live Match Centre** — Real-time scoreboard displaying batting/bowling teams, score, wickets, overs, run rate, required run rate, striker/non-striker, current bowler, last 6 deliveries, full scorecard, and ball-by-ball commentary.
- **Continuous Ball Simulator** — Realistic T20 demo fixture (`demo`) generating deliveries every 3 seconds with dots, singles, doubles, triples, fours, sixes, wickets, wides, no-balls, byes, leg-byes, strike rotation, bowler changes, innings breaks, and chase results.
- **Gap-Free WebSocket Reconnection** — Socket.IO endpoint at `/ws` with `matchId` and `since` sequence replay plus race-condition buffering so disconnected fans never miss or duplicate a delivery.
- **Over Predictions & Live Leaderboard** — Predict `0–5`, `6–10`, or `11+` runs before an over begins. One pick per user per innings and over. Automatic settlement awards **10 pts** (exact), **3 pts** (adjacent), or **0 pts** (miss) and broadcasts updated standings live.
- **Fan Zone Chat** — Match-specific live chat with message validation, sliding-window rate limit (**5 messages / 10 seconds**), and AI moderation (HTTP `422` on abusive content) with deterministic fallback filtering.
- **Ask the Match** — Grounded match assistant answering questions strictly from stored PostgreSQL delivery data (never invents stats; explicitly states when data is unavailable).
- **Thoughtful AI Integration** — Supports Gemini or Groq for async commentary polish, grounded Q&A, and chat moderation without ever blocking core score updates or WebSocket broadcasts.
- **Authentication & RBAC** — JWT authentication, bcrypt password hashing, server-verified `FAN`/`ADMIN` roles, and admin-only simulator controls.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 18, Vite, JavaScript, Modular CSS3 (no Tailwind), React Router, Axios, Socket.IO Client |
| Backend | Node.js, Express.js, Socket.IO, JWT, bcryptjs, Zod, Helmet, express-rate-limit |
| Database | PostgreSQL, Prisma ORM |
| Scaling | Redis + `@socket.io/redis-adapter` (optional pub/sub adapter, graceful single-node fallback) |
| AI | Gemini API or Groq API (with deterministic local fallbacks) |
| Testing | Node.js built-in test runner (`node:test`), Supertest, Socket.IO Client |

## Project Structure

```
.
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma        # Normalized PostgreSQL schema
│   │   ├── migrations/          # SQL migration files
│   │   └── seed.js              # Idempotent match + env-driven admin seed
│   ├── src/
│   │   ├── config/              # Env, Prisma, Redis Socket.IO adapter
│   │   ├── domain/              # Pure cricket rules, match state & prediction scoring
│   │   ├── middleware/          # Auth/RBAC, validation, rate limiting, error handling
│   │   ├── repositories/        # Prisma PostgreSQL store & test memory store
│   │   ├── routes/              # REST API routes
│   │   ├── services/            # Auth, match, prediction, chat, simulator, AI modules
│   │   └── ws/                  # Socket.IO /ws server with replay buffering
│   └── tests/                   # Unit, API, WS replay, rate-limit, moderation tests
├── frontend/
│   ├── src/
│   │   ├── components/          # Scoreboard, Commentary, AskMatch, Chat, Predictions
│   │   ├── context/             # AuthContext, MatchContext (WS reconnect + dedup)
│   │   ├── pages/               # Home, Live Match, Predictions, Leaderboard, Fan Zone, Profile, Auth
│   │   ├── services/            # Axios client & Socket.IO client
│   │   └── styles/              # Modular CSS3 design system
├── docker-compose.yml           # Local PostgreSQL 16 + Redis 7
├── render.yaml                  # Persistent Node.js backend blueprint
├── .env.example
└── ARCHITECTURE.md
```

## Screenshots

> Add screenshots of the live scoreboard, commentary feed, predictions page, leaderboard, and mobile bottom navigation after running locally or deploying.
>
> - `docs/screenshots/home-desktop.png`
> - `docs/screenshots/live-match-desktop.png`
> - `docs/screenshots/predictions-mobile.png`
> - `docs/screenshots/fan-zone-desktop.png`

## Local Setup Instructions

### 1. Start PostgreSQL and Redis

```bash
docker compose up -d
```

### 2. Configure environment variables

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Update `backend/.env` with a strong `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optionally `GEMINI_API_KEY` or `GROQ_API_KEY`.

### 3. Install dependencies

```bash
npm run install:all
```

### 4. Generate Prisma client, apply migrations, and seed

```bash
npm run db:generate
npm --prefix backend run db:deploy
npm run db:seed
```

### 5. Run development servers

In terminal 1 (backend API, simulator & `/ws`):

```bash
npm run dev:backend
```

In terminal 2 (frontend Vite dev server):

```bash
npm run dev:frontend
```

Open `http://localhost:5173`.

> **Note:** To preview the app without running PostgreSQL locally, set `STORAGE_MODE=memory` in `backend/.env`. Production and migrations always use PostgreSQL via Prisma.

## Environment Variables

| Variable | Description | Default |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL connection string | required |
| `STORAGE_MODE` | `prisma` (PostgreSQL) or `memory` | `prisma` |
| `REDIS_URL` | Redis URL for Socket.IO pub/sub scaling | optional |
| `JWT_SECRET` | Signing secret for JWT tokens (16+ chars) | required in prod |
| `JWT_EXPIRES_IN` | Token lifetime | `7d` |
| `ADMIN_EMAIL` | Email for seeded admin account | optional |
| `ADMIN_PASSWORD` | Password for seeded admin account (8+ chars) | optional |
| `ADMIN_NAME` | Display name for seeded admin | `Match Admin` |
| `PORT` | Backend HTTP/WS port | `4000` |
| `CORS_ORIGIN` | Allowed comma-separated frontend origins | `http://localhost:5173` |
| `SIMULATOR_ENABLED` | Enable continuous ball generator | `true` |
| `SIMULATOR_INTERVAL_MS` | Delay between deliveries (ms) | `3000` |
| `AI_PROVIDER` | `gemini`, `groq`, or `none` | `gemini` |
| `GEMINI_API_KEY` | Google Gemini API key | optional |
| `GEMINI_MODEL` | Gemini model name | `gemini-2.0-flash` |
| `GROQ_API_KEY` | Groq API key | optional |
| `GROQ_MODEL` | Groq model name | `llama-3.1-8b-instant` |
| `VITE_API_URL` | Backend REST URL for frontend | proxy in dev |
| `VITE_WS_URL` | Backend WebSocket URL for frontend | proxy in dev |

## API Reference

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Returns `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | Public | Body: `{ email, password, name }`. Returns `{ token, user }` (`201`) |
| `POST` | `/api/auth/login` | Public | Body: `{ email, password }`. Returns `{ token, user }` (`200`) |
| `GET` | `/api/auth/me` | JWT | Returns authenticated user profile |
| `GET` | `/api/matches` | Public | Returns available matches with computed summaries |
| `GET` | `/api/matches/:id` | Public | Returns full live snapshot and balls for a match |
| `GET` | `/api/matches/:id/balls?since=seq` | Public | Returns all deliveries with `seq > since` ascending |
| `GET` | `/api/matches/:id/predictions` | JWT | Returns user's prediction history and next open over |
| `POST` | `/api/matches/:id/predictions` | JWT | Body: `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET` | `/api/matches/:id/leaderboard` | Public | Returns ranked match standings |
| `GET` | `/api/matches/:id/chat` | Public | Returns recent chat messages |
| `POST` | `/api/matches/:id/chat` | JWT | Body: `{ text }`. Rate limited 5/10s; `422` if abusive |
| `POST` | `/api/matches/:id/ask` | Public | Body: `{ question }`. Returns `{ "answer": "..." }` |
| `POST` | `/api/matches/:id/simulate` | Admin | Actions: `step`, `start`, `stop`, `reset`, `status` |

## WebSocket Contract

Connect with Socket.IO at path `/ws`:

```js
io(WS_URL, {
  path: '/ws',
  query: { matchId: 'demo', since: '12' },
  auth: { token }, // optional
});
```

Events emitted by the server:
- `ball` — `{ type: "ball", seq, matchId, innings, over, ball, runs, wicket, extras, commentary, ... }`
- `sync_complete` — `{ matchId, lastSeq, replayedCount }`
- `commentary_update` — `{ type: "commentary_update", matchId, seq, commentary }`
- `leaderboard_update` — `{ innings, over, actualRuns, settled, leaderboard }`
- `chat_message` — `{ id, matchId, userId, userName, text, createdAt }`
- `match_status` — `{ type, matchId, status, statusText }`

## Running Tests

```bash
npm run test:backend
```

Test suites cover cricket rules (wides, no-balls, wickets, over transitions, chase completion), prediction scoring and locks, REST API contract & RBAC, WebSocket reconnect/replay race protection, chat rate limiting (5/10s), AI moderation (`422`), and grounded Ask the Match behavior.

## Deployment

### Backend (Render / Railway)

Deploy `backend/` as a **persistent Node.js web service** (do not use serverless functions for the continuously running simulator or WebSocket server).

- Included Blueprint: `render.yaml` and `backend/Dockerfile`
- Build command: `npm ci && npx prisma generate`
- Start command: `npx prisma migrate deploy && npm start`
- Health check: `/api/health`
- Configure `DATABASE_URL`, `REDIS_URL` (optional), `JWT_SECRET`, `CORS_ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and AI keys in the dashboard.

### Frontend (GitHub Pages)

GitHub Pages hosts the static React frontend at `https://<username>.github.io/KRIZZ/`. Because GitHub Pages cannot run a persistent Node.js server or WebSocket engine, deploy the backend on Render/Railway first, then wire its URLs:

1. Open **Settings → Pages** on GitHub and set **Source** to **GitHub Actions**.
2. Open **Settings → Secrets and variables → Actions → Variables** and add:
   - `VITE_API_URL` — your deployed backend URL (e.g. `https://krikbuzz-live-api.onrender.com`)
   - `VITE_WS_URL` — your deployed backend URL (same origin for Socket.IO `/ws`)
3. Set `CORS_ORIGIN` on the backend to `https://<username>.github.io` (without a trailing slash).
4. Push to `main` (or trigger **Actions → Deploy Frontend to GitHub Pages** manually).

The workflow in `.github/workflows/deploy-pages.yml` builds with `VITE_BASE_PATH=/KRIZZ/` and adds `404.html` for client-side route reloads. `.github/workflows/ci.yml` runs backend tests, Prisma schema validation, and the frontend build on every push and pull request.

### Frontend (Vercel)

- Set Root Directory to `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Set `VITE_API_URL` and `VITE_WS_URL` to your deployed backend URL
- `frontend/vercel.json` is preconfigured for SPA route rewrites.
