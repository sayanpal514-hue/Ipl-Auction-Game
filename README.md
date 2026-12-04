# 🏏 IPL Auction Live

A real-time multiplayer IPL auction simulator where you and your friends can draft players just like the real thing — with live bidding, RTM cards, overseas caps, and full squad management.

**Live demo:** https://ipl-auction10.vercel.app

---

## Features

- 🎯 **Real-time bidding** — Socket.io powered live auction with countdown timer
- 🏟️ **10 IPL franchises** — All official teams with their colors and branding
- 👥 **Multiplayer rooms** — Create a room, share the code, everyone joins instantly
- 🌍 **282 players** — Full pool including internationals and domestic stars
- 🔄 **RTM cards** — Right to Match mechanic, just like the real auction
- 🌐 **Overseas cap** — Configurable limit per team
- 📊 **Squad view** — See every team's picks and remaining purse in real time
- 📸 **Player cards** — Export shareable player cards via `/api/export-card`
- 🎮 **Spectator mode** — Watch without joining a team

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14, React, Tailwind CSS, Socket.io client |
| Backend | Node.js, Express, Socket.io |
| Database | PostgreSQL (prod) / SQLite built-in (dev) |
| Cache | Redis (prod) / In-memory (dev) |
| Monorepo | npm workspaces |
| Shared types | `@ipl/shared` TypeScript package |

---

## Project Structure

```
IPL-AUCTION/
├── apps/
│   ├── web/          # Next.js frontend
│   └── server/       # Express + Socket.io backend
├── packages/
│   └── shared/       # Shared TypeScript types & constants
├── players_seed.json # 282-player dataset
└── render-build.sh   # Build script for Render deployment
```

---

## Local Development

### Prerequisites
- Node.js 22+
- npm 10+

### Setup

```bash
# Clone the repo
git clone https://github.com/sportlive18/IPL-AUCTION.git
cd IPL-AUCTION

# Install all dependencies
npm install

# Copy env file
cp .env.example .env
```

### Run locally

```bash
# Start both frontend and backend together
npm run dev
```

- Frontend: http://localhost:3000
- Backend: http://localhost:4000

No database setup needed — the server uses SQLite and in-memory Redis automatically when `DATABASE_URL` and `REDIS_URL` are not set.

---

## Environment Variables

### Backend (`apps/server`)

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | Server port (default: `4000`) |
| `CORS_ORIGIN` | No | Allowed frontend origin (default: `*`) |
| `DATABASE_URL` | No | PostgreSQL connection string. Leave blank for SQLite |
| `REDIS_URL` | No | Redis connection string. Leave blank for in-memory |

### Frontend (`apps/web`)

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes (prod) | Backend URL (default: `http://localhost:4000`) |

---

## Deployment

### Frontend — Vercel

1. Import the repo on [vercel.com](https://vercel.com)
2. Set **Root Directory** to `apps/web`
3. Add env variable: `NEXT_PUBLIC_API_URL=<your-backend-url>`
4. Deploy

### Backend — Render

1. Create a new **Web Service** on [render.com](https://render.com)
2. Connect the `sportlive18/IPL-AUCTION` repo
3. Set:
   - **Root Directory:** *(leave blank)*
   - **Build Command:** `bash render-build.sh`
   - **Start Command:** `node apps/server/dist/index.js`
   - **Node Version:** 22
4. Add env variables:
   - `CORS_ORIGIN=https://your-vercel-app.vercel.app`
   - `NODE_ENV=production`
5. Optionally add a free PostgreSQL database and set `DATABASE_URL`

---

## How to Play

1. Go to the app and click **Create Room**
2. Choose your franchise, configure auction settings (purse, timer, sets, RTM)
3. Share the 6-character room code with friends
4. Everyone joins → Host starts the auction
5. The auctioneer nominates players → Teams bid → Highest bid wins
6. Use RTM to match the winning bid and reclaim your old player
7. Auction ends when all sets are complete or players are unsold

---

## Scripts

```bash
npm run dev        # Run frontend + backend in parallel
npm run build      # Build all packages
npm test           # Run server tests
```

---

## 📄 License
This project is licensed under the **GNU General Public License v3.0**.

See the [LICENSE](./LICENSE) file for full details.

**Made by Sayan**
