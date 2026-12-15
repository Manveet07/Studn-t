# Studn't — Peer Doubt Resolution Platform

## 🚀 Live Demo

**[Visit Studn’t – Live Website](https://stud-nt.netlify.app/)**

> **Help that floats to the right people.**  
> Post a doubt, get matched by skill, and help others in return. No more shouting into the void — your question finds the one person who knows.

[![Phase](https://img.shields.io/badge/Phase-2%20%E2%80%94%20Express%20%2B%20MongoDB-blue)](#tech-stack)
[![Storage](https://img.shields.io/badge/Storage-MongoDB%20Atlas-informational)](#tech-stack)
[![License](https://img.shields.io/badge/License-MIT-green)](#)

---

## Screenshots

### Landing Page
![Landing](public/assets/screenshots/landing.png)

### Dashboard — Live Doubt Pool
![Dashboard](public/assets/screenshots/dashboard.png)
> Doubts float as bubbles — bigger means higher urgency, brighter glow means stronger skill match with you.

### Post a Doubt
![Post Doubt](public/assets/screenshots/post-doubt.png)

### Notifications
![Notifications](public/assets/screenshots/notifications.png)

### Profile
![Profile](public/assets/screenshots/profile.png)

### Leaderboard
![Leaderboard](public/assets/screenshots/leaderboard.png)

### Sign Up
![Signup](public/assets/screenshots/signup.png)

### Login
![Login](public/assets/screenshots/login.png)

---

## The Problem

Students have no structured peer channel for getting help:

| Channel | Problem |
|---|---|
| WhatsApp / Telegram | Doubts drown in noisy group chats. No structure, no tracking. |
| Stack Overflow / Quora | Generic answers — not your professor, not your syllabus. |
| Office Hours | Fixed slots, long queues — urgency and availability never align. |

**Studn't** solves this with skill-based matching, urgency ranking, and a reputation system that rewards consistent helpers.

---

## Features

- **Live Bubble Pool** — Open doubts render as physics bubbles on a canvas. Bubble size = urgency. Glow intensity = how well the doubt matches your skills.
- **Skill-Based Matching** — Declare your academic and non-academic skills at signup. Only relevant doubts are shown to you (≥ 60% match threshold).
- **Post a Doubt** — Set urgency (0–100 slider), add subject tags, and optionally specify a course + professor for exam-related doubts.
- **Claim & Answer** — Claim any doubt you can help with. Reply through a threaded answer system. The person who posted decides when it's resolved.
- **My Doubts Panel** — Three tabs: Active (doubts you posted), Claimed (doubts you're answering), Solved (resolved history).
- **Reputation System** — Decay-weighted score. Recent ratings move it meaningfully but one bad rating won't tank you. New users start at 50/100 — no cold-start penalty.
- **Leaderboard** — Daily / monthly / all-time rankings by reputation and contributions.
- **Notifications** — In-app bell alerts for claims, replies, resolutions, and ratings; the dashboard refreshes by polling rather than push.
- **Profile** — Skill rings, reputation level, badges, activity feed, and a terminal-style details panel.

---

## How It Works

```
Sign Up → declare skills (academic + non-academic)
    ↓
Dashboard → see open doubts as bubbles, ranked by urgency × match strength
    ↓
Click a bubble → read the full doubt, claim it if you can help
    ↓
Reply with your answer → doubt author marks it resolved
    ↓
Both parties rate each other → reputation updates
```

---

## The Algorithms

All three are **pure functions** — no DOM refs, no side effects. Paste into a Node REPL to test.

### `matchScore(doubt, user)` → `0..1`
Measures how well a doubt fits a user's declared skills.
- **Academic doubts** — tag overlap between doubt's subject tags and user's `academicSkills`.
- **Exam/logistics doubts with a `courseContext`** — exact `course + professor` string match scores significantly higher than a category-only match, because lived experience with that specific class is what actually helps.

### `priorityScore(doubt, candidateUsers, now)` → `number`
Ranks doubts in the pool. Combines:
- `w1 × helperAvailabilityWeight` — how many eligible helpers exist right now
- `w2 × matchStrength` — average match score across eligible helpers
- `w3 × waitTimeMinutes` — doubts waiting longer get a ranking boost

Tie-break: earlier `createdAt` wins on identical scores.

### `reputationScore(previousRep, recentRatings, decayFactor = 0.7)` → `number`
```
newRep = decayFactor × previousRep + (1 − decayFactor) × avgOfRecentRatings
```
- Decay factor `0.7` means recent ratings move the score meaningfully without whiplash.
- Seeds at `50` (neutral midpoint) — new users are never penalised just for being new.

---

## Tech Stack

| Layer | Tech |
|---|---|
| UI | React 19 + Vite |
| API server | Node.js + Express REST API (`server/`) |
| Database | MongoDB Atlas with Mongoose |
| Auth | bcrypt password hashing + JWT bearer tokens |
| API client | [`src/services/api.js`](src/services/api.js) — native `fetch()` wrapper |
| Canvas | `<canvas>` API — bubble physics + background animations |
| Routing | React page routes in `src/routes/` |
| Build | Vite creates the static app in `dist/`; the API runs separately |

**Dependency rule:** [`src/services/api.js`](src/services/api.js) is the only module that calls the API, and [`src/utils/store.js`](src/utils/store.js) is the only module that touches `localStorage`.

---

## Project Structure

```
/
├── src/
│   ├── App.jsx
│   ├── components/              Shared React UI, grouped by role
│   ├── context/                 Authentication and application state
│   ├── hooks/                   Shared React hooks
│   ├── pages/                   Landing, auth, dashboard, profile, leaderboard, room
│   ├── routes/                  React route dispatch and guards
│   ├── services/                API client and domain services
│   ├── styles/                  App and page styles
│   └── utils/                   Models, algorithms, storage and helpers
├── public/assets/               Static assets copied to dist/
├── server/                      Express API, MongoDB models, gRPC services
├── package.json                 Root Vite/React app scripts
├── vite.config.js
└── render.yaml                  Render API deploy blueprint
```

The React app shell, route guards, auth context, and room features live in `src/`. To avoid changing existing page behavior during the move, the main legacy page templates and DOM controllers are currently retained under `src/services/compat/` and mounted by React page wrappers. This is a compatibility stage, not yet a full component-by-component rewrite of every screen.

---

## Getting Started

```bash
git clone https://github.com/Manveet07/Studn-t.git
cd Studn-t
```

### 1. Configure MongoDB Atlas

1. Create a MongoDB Atlas cluster and database user.
2. In Atlas Network Access, allow your current IP address (avoid `0.0.0.0/0` except for temporary testing).
3. Copy the Node.js connection string.
4. Create `server/.env` and set `MONGODB_URI` to your connection string — URL-encode special characters in the database username/password if needed — plus a long random `JWT_SECRET`.
6. Local uploads use disk. Production uploads use MongoDB GridFS when `STORAGE_DRIVER=gridfs`; file data then counts toward your Atlas storage quota.
7. Never commit `.env` or share credentials publicly.

### 2. Install dependencies

```bash
npm install
```

Install the API dependencies in a second terminal:

```bash
cd server
npm install
npm run dev
```

The API runs at `http://localhost:5000`. Check `http://localhost:5000/api/health`.

### 3. Start the React app

From the project root:

```bash
npm run dev
```

Vite serves the app at `http://localhost:5173` and proxies API and upload requests to the local server. Set `VITE_API_BASE_URL` only when using a non-default API URL.

### 4. Deploy the app and API

- Deploy the API using `render.yaml`. The service root is `server/`; set `MONGODB_URI` and `JWT_SECRET` in Render's environment settings. `FRONTEND_ORIGIN` is set to `https://stud-nt.netlify.app` in the blueprint.
- Deploy the repository root to Netlify; [`netlify.toml`](netlify.toml) builds the React app into `dist/` and proxies `/api/*` and `/uploads/*` to `https://studn-t.onrender.com`.
- The Netlify proxy target and media base URL are set to `https://studn-t.onrender.com`. If the Render service URL changes, update the proxy targets in `netlify.toml` and `PUBLIC_BASE_URL` in Render.
- Render selects GridFS for uploads. This is durable across service redeploys, but consumes Atlas database storage; monitor your cluster quota.
- The database health endpoint is `GET /api/health`. CI exercises the project, rate limits, gRPC upload/download, and room flows against a disposable MongoDB service.

Email verification and password-reset email are not implemented in this checkout. Do not configure or advertise mail delivery as active until those flows and a mail provider are added.

---

## REST API Routes

| Method | Endpoint | Purpose | Auth |
|---|---|---|---|
| GET | `/api/health` | Check API server | No |
| POST | `/api/auth/register` | Create account | No |
| POST | `/api/auth/login` | Log in | No |
| GET | `/api/auth/me` | Current signed-in user | Yes |
| GET | `/api/users/leaderboard` | Leaderboard data | No |
| GET/PATCH | `/api/users/me` | Read/update own profile | Yes |
| GET/POST | `/api/doubts` | List/create doubts | POST requires auth |
| GET | `/api/doubts/:id` | Doubt and replies | No |
| PATCH | `/api/doubts/:id` | Edit own doubt | Yes |
| POST | `/api/doubts/:id/claim` | Claim an open doubt | Yes |
| POST | `/api/doubts/:id/replies` | Reply to a doubt | Yes |
| POST | `/api/doubts/:id/resolve` | Resolve own doubt | Yes |
| POST | `/api/doubts/:id/rating` | Rate the helper | Yes |
| POST | `/api/replies/:id/vote` | Like/dislike a reply | Yes |
| POST | `/api/replies/:id/best-answer` | Mark best answer | Yes |
| GET/POST | `/api/events/me`, `/api/events` | Contribution events | Yes |
| GET/POST | `/api/notifications` | List/create notifications | Yes |
| PATCH | `/api/notifications/:id/read`, `/api/notifications/read-all` | Mark read | Yes |
| POST | `/api/uploads` | Upload one attachment via gRPC to the selected storage driver | Yes |
| GET/POST/PATCH | `/api/sessions` and `/api/sessions/:id` | Request and manage a live session | Yes |
| GET/POST | `/api/sessions/:id/events` | Read or append room events | Yes |

---

## Fetch Examples

### GET — load doubts

```js
const response = await fetch('http://localhost:5000/api/doubts');
const data = await response.json();

if (!response.ok) throw new Error(data.message || 'Could not load doubts');
console.log(data.doubts);
```

### POST — create a doubt

```js
const token = localStorage.getItem('studnt_token');

const response = await fetch('http://localhost:5000/api/doubts', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  },
  body: JSON.stringify({
    title: 'How does normalization work?',
    description: 'Can someone explain 2NF and 3NF with an example?',
    course: 'DBMS',
    category: 'academic',
    tags: ['DBMS'],
    urgency: 'medium'
  })
});

const data = await response.json();
if (!response.ok) throw new Error(data.message || 'Could not create doubt');
console.log(data.doubt);
```

[`src/services/api.js`](src/services/api.js) wraps `fetch`, attaches the saved JWT when available, and turns API errors into readable messages. Login, signup, doubt actions, notifications, leaderboard, profile, uploads, and sessions use the API server.

---

## Data Model

The client shape below maps onto the Mongoose models in `server/models/`.

```js
// users
{
  id, name, username, university, year, branch,
  academicSkills,      // from categories.js taxonomy
  nonAcademicSkills,   // optional
  reputationScore,     // starts at 50, not 0
  ratingHistory,
  createdAt
}

// doubts
{
  id, authorId, category, tags, courseContext,
  description, urgency,  // 0–100 slider
  status,                // "open" | "claimed" | "resolved"
  claimedBy, createdAt, claimedAt, resolvedAt, ratingGiven
}
```

---

## Security Notes

- Passwords are hashed on the server; the API never returns the password hash.
- Keep the Atlas URI and JWT secret only in `server/.env`.
- Configure Atlas Network Access narrowly.
- Login and registration have IP-based rate limits. Keep production HTTPS enabled and review the localStorage JWT/session strategy before broad public use.
- Rotate credentials immediately if an Atlas URI, database password, or JWT secret is accidentally shared; never paste secret values into source control, issues, or chat.
- The GridFS storage option keeps uploads in Atlas, but it does not replace database backups. Configure and test Atlas backups before depending on stored attachments or reputation data.

---

## Roadmap

| Phase | Status | Details |
|---|---|---|
| Phase 1 | ✅ Complete | Vanilla JS, LocalStorage, all core features |
| Phase 2 | 🚧 In progress | Express + MongoDB Atlas + JWT — core doubt, notification, leaderboard, profile and room flows use the API; remaining work includes email verification/reset, search and pagination, realtime delivery, backups and account lifecycle features |

---

## Team

| Name | Branch | Contributions |
|---|---|---|
| **Manveet** | `Manveet` | Core architecture, landing page, dashboard UI, bug fixes |
| **Riya** | `riya` | Bubble pool polish, page transitions, mobile responsiveness |
| **Heer** | `heer` | Reply system, leaderboard, notification UI, profile styling |

---

## License

MIT — built for learning, feel free to fork and extend.
