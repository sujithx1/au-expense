# Ride Expenses

Log every auto / cab ride (Rapido, Uber, Ola…) with the date, amount and payment screenshot, so you don't have to dig through payment history at the end of the month.

- Sign up with email + password; each person sees only their own rides.
- Phone: card list grouped by day. Laptop: table with totals and screenshot thumbnails.
- Suggests **Morning** before 3 PM and **Evening** after, reuses your last ride type and app, and offers your recent amounts as one-tap buttons.
- Warns if you already logged a morning/evening ride on that date.
- Screenshots are compressed in the browser before upload.
- Export any month to CSV for reimbursement.

## Stack

| Part | Tech | Deploy to |
|---|---|---|
| Frontend (`client/`) | React + Vite + TypeScript, run with Bun | Vercel or Netlify |
| Backend (`server/`) | Bun + Express + TypeScript, JWT login, argon2id hashing (built into Bun) | Render |
| Database | PostgreSQL | Neon (free) |

Everything is written in TypeScript. Bun is the runtime and package manager for both parts (`bun install`, `bun run …`) and runs the backend `.ts` files directly, so there is no compile step. Run `bun run typecheck` in either folder to check types; the frontend build also type-checks first.

Screenshots are stored in Postgres (`BYTEA`), so there is no extra file-storage service to set up.

```
client/   React app (src/App.tsx, Dashboard.tsx, RideForm.tsx, api.ts, types.ts …)
server/   Express API (src/index.ts, auth.ts, rides.ts, db.ts)
render.yaml          Render blueprint for the API
client/netlify.toml  Netlify build settings
```

## Run locally

Needs [Bun](https://bun.sh) 1.3+ and a Postgres database (Docker is easiest).

```bash
docker run -d --name rides-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=rides -p 127.0.0.1:5460:5432 postgres:16-alpine
```

Backend:

```bash
cd server
cp .env.example .env   # set DATABASE_URL (port 5460 above) and a long JWT_SECRET
bun install
bun run dev            # http://localhost:4000 (Bun loads .env automatically)
```

Frontend (in another terminal):

```bash
cd client
cp .env.example .env   # VITE_API_URL=http://localhost:4000
bun install
bun run dev            # http://localhost:5173
```

Tables are created automatically when the server starts.

## Deploy

### 1. Database — Neon
1. Create a free project at neon.tech.
2. Copy the connection string (it ends with `?sslmode=require`).

### 2. Backend — Render
1. Render → **New → Blueprint** → choose this GitHub repo (it reads `render.yaml`).
   Or **New → Web Service** with: Root directory `server`, Build `bun install --frozen-lockfile`, Start `bun run start`, env `BUN_VERSION=1.3.14`.
2. Set environment variables:
   - `DATABASE_URL` — the Neon connection string
   - `JWT_SECRET` — a long random string (the blueprint generates one)
   - `CLIENT_URL` — your frontend URL from step 3 (you can fill this in after step 3)
3. Check `https://<your-api>.onrender.com/api/health` returns `{"ok":true}`.

Render's free plan sleeps after 15 minutes without traffic; the first request after that takes ~30–60 seconds. The app shows "Waking up the server…" while it waits.

### 3. Frontend — Vercel or Netlify
- **Vercel:** Add New → Project → this repo → **Root Directory: `client`** (Vite and Bun are detected automatically from `bun.lock`).
- **Netlify:** Add new site → this repo → **Base directory: `client`** (build settings come from `client/netlify.toml`).

Set the environment variable `VITE_API_URL` to your Render URL (e.g. `https://ride-expenses-api.onrender.com`, no trailing slash), then deploy.

### 4. Connect them
Put the frontend URL in Render's `CLIENT_URL` (comma-separate several, e.g. a Vercel URL and a custom domain) and redeploy the backend. Open the site on your phone and choose **Add to Home Screen**.

## API

All `/api/rides` routes need `Authorization: Bearer <token>`.

| Method | Path | |
|---|---|---|
| POST | `/api/auth/register` | `{ name, email, password }` → `{ token, user }` |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }` |
| GET | `/api/auth/me` | current user |
| GET | `/api/rides?month=2026-12` | rides in a month |
| GET | `/api/rides?recent=50` | latest rides (for suggestions) |
| POST | `/api/rides` | `{ date, slot, ride, app, amount, note, screenshot? }` (screenshot = data URL) |
| PUT | `/api/rides/:id` | same body; `screenshot` omitted = keep, `null` = remove |
| DELETE | `/api/rides/:id` | |
| GET | `/api/rides/:id/screenshot` | the image |
| GET | `/api/health` | `{ ok: true }` |
