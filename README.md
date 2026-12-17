# SRUJAN MAIN PANEL — Activities Dashboard & Single Deployment

One parent dashboard web page and unified gateway hosting the two activities on a single port (`PORT`, default `3000`):

| Path | Activity | Key Sub-routes |
|---|---|---|
| `/` | **Parent Dashboard** | Overview cards, live activity health, embedded workspace switcher, **Admin Controls** |
| `/timeline/` | **Marvel Timeline Scramble** | `/timeline/` (Portal), `/timeline/register`, `/timeline/leaderboard`, `/timeline/admin` |
| `/trivia/` | **DOOMSDAY Trivia** | `/trivia/` (Arena), `/trivia/leaderboard`, `/trivia/admin` |

## Admin Visibility Controls
- Click **Admin Controls** on the top right of the dashboard and unlock with `PANEL_ADMIN_PASSWORD` (default: `srujan-admin-2026`).
- Toggle each activity **Visible** or **Hidden** for participants (persisted in `data/visibility.json` and pushed live via SSE).
- Hidden activities disappear from participant dashboards and return a standby page on participant routes, while your unlocked admin browser and child `/admin` routes remain accessible.

## Local Quick Start

```bash
npm run install:all
npm run build
npm start
```

Open `http://localhost:3000/`.

## Single-Service Deployment (Render / Railway / VPS)

- **Build Command:** `npm run install:all && npm run build`
- **Start Command:** `npm start`
- **Health Check:** `/healthz`
- Set `PANEL_ADMIN_PASSWORD`, `TIMELINE_ADMIN_PASSWORD`, and `TRIVIA_ADMIN_PASSWORD` in environment variables (see `.env.example`).
