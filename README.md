# CodeSquad — LeetCode & GeeksforGeeks Progress & Alert Tracker

A shared website for you and your friends to track daily coding progress on **LeetCode** and **GeeksforGeeks**, compare streaks on a leaderboard, visualize activity heatmaps, and get **daily coding alerts** right inside the browser.

## Features

- **Squad Leaderboard**: Live daily countdown timer, Safe / In Progress / At Risk / Missed badges, Easy/Medium/Hard breakdown, streak counter, and per-member quick actions.
- **LeetCode & GeeksforGeeks Sync**:
  - Fetches live stats, streaks, submission calendar, and recent accepted problems from LeetCode's GraphQL API.
  - Fetches live GeeksforGeeks profile stats (total solved, coding score, streak) with a resilient HTML fallback.
  - Includes a **`+ Log`** button for manual check-ins when a platform is temporarily unavailable or you solve problems elsewhere.
- **Progress & Analytics**:
  - 14-day & 30-day stacked bar charts (compare LeetCode vs GFG, or friend vs friend).
  - 12-week contribution heatmap (squad combined or individual friend view).
  - Difficulty breakdown chart and recent submissions feed.
- **Web Alert Center**:
  - Customizable daily problem goal, deadline time, timezone (defaults to `Asia/Kolkata`), and alert lead window.
  - One-click **Browser Notifications** (`Notification API`) + subtle **Web Audio chime** (no external sound files needed).
  - Instant **Nudge / Alert Squad** button & per-friend alert toggles.
  - Optional Discord/Slack webhook support if you ever want background pings when nobody has the site open.
  - Full Alert History log.
- **Persistent Storage**: Automatically stores members, logs, alert history, and settings in `data/db.json`.

## Run Locally

```bash
npm install
npm run dev
```

This runs both:
- Frontend (Vite): `http://localhost:5173`
- Backend API (Express): `http://localhost:3001`

### Production Build (single server)

```bash
npm run build
npm start
```

Open `http://localhost:3001`.

## Deploy Free (Share One URL With Your Friends)

### Option 1: Render (Recommended)
1. Push this folder to a GitHub repository.
2. On [Render](https://render.com), click **New → Blueprint** (it automatically reads `render.yaml`) or **New → Web Service**.
3. Build command: `npm install && npm run build`
4. Start command: `npm start`
5. Share the generated `https://...onrender.com` link with your friends!

> **Note:** On free ephemeral tiers (like Render's free plan), `data/db.json` resets on redeploys/restarts unless you attach a persistent disk or switch `server/store.js` to a free database (e.g., Supabase / Turso / Neon).

### Option 2: Docker
```bash
docker build -t codesquad .
docker run -p 3001:3001 -v $(pwd)/data:/app/data codesquad
```

## Notes on Sample Data
On first launch, CodeSquad includes 4 **DEMO** friends so you can immediately explore the leaderboard, charts, heatmap, and alert system. Click **Clear Demo Data** at the top banner whenever you're ready to add your real squad usernames.
