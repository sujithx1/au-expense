# Ride Expenses

Log every auto / cab ride (Rapido, Uber, Ola…) with the date, amount and payment screenshot, so you don't have to dig through payment history at the end of the month.

- Sign up with a username + password (3–30 characters: letters, numbers, `.` `_` `-`; not case-sensitive); each person sees only their own rides.
- **Account** screen (tap your username): change your username or password; both ask for your current password. Email + verification is planned and hidden behind `SHOW_EMAIL` in `client/src/Account.tsx`.
- Phone: card list grouped by day. Laptop: table with totals and screenshot thumbnails.
- Suggests **Morning** before 3 PM and **Evening** after, reuses your last ride type and app, and offers your recent amounts as one-tap buttons.
- Warns if you already logged a morning/evening ride on that date.
- Screenshots are compressed in the browser and uploaded straight to Cloudinary (private, viewable only through signed links).
- Export any month to **Excel** (.xlsx: real dates and ₹ amounts, live Total plus Morning/Evening/Other subtotals, a clickable screenshot link per ride, missing screenshots in red) or CSV for reimbursement. The Excel library loads only when you export.

## Stack

| Part | Tech | Deploy to |
|---|---|---|
| Frontend (`client/`) | React + Vite + TypeScript, run with Bun | Vercel or Netlify |
| Backend (`server/`) | Bun + Hono + TypeScript, JWT login (hono/jwt), argon2id hashing (built into Bun) | Render (Docker) |
| Database | PostgreSQL | Neon (free) |
| Screenshots | Cloudinary (private images) | Cloudinary (free) |

Everything is written in TypeScript. Bun is the runtime and package manager for both parts (`bun install`, `bun run …`) and runs the backend `.ts` files directly, so there is no compile step. Run `bun run typecheck` in either folder to check types; the frontend build also type-checks first.

### How screenshots are stored

1. The browser compresses the image and asks the API for an upload signature (`POST /api/rides/upload-signature`).
2. The browser uploads the image **directly to Cloudinary** as a private ("authenticated") image in `ride-expenses/<userId>/`.
3. It sends Cloudinary's `public_id`, `version` and `signature` with the ride; the API verifies them and stores only the `public_id` in Postgres.
4. When rides are listed, the API returns signed links (`screenshotUrl`, `thumbUrl`), so the images are never public.

Replacing or removing a screenshot, or deleting a ride, deletes the old image from Cloudinary. Screenshots saved in the database by older versions are moved to Cloudinary automatically on startup.

```
client/   React app (src/App.tsx, Dashboard.tsx, RideForm.tsx, api.ts, types.ts …)
server/   Hono API (src/index.ts, auth.ts, rides.ts, db.ts, rateLimit.ts, env.ts)
server/Dockerfile    Docker image for the API (oven/bun, non-root)
render.yaml          Render blueprint for the API (Docker)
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
cp .env.example .env   # set DATABASE_URL (port 5460 above), a long JWT_SECRET and CLOUDINARY_URL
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

### 1b. Screenshots — Cloudinary
1. Create a free account at cloudinary.com.
2. Dashboard → **API Keys** → copy the **API environment variable** (`cloudinary://API_KEY:API_SECRET@CLOUD_NAME`).

### 2. Backend — Render
1. Render → **New → Blueprint** → choose this GitHub repo (it reads `render.yaml`).
   Render builds `server/Dockerfile`. Or create it by hand: **New → Web Service** → this repo → Language **Docker**, Root directory `server`.
2. Set environment variables:
   - `DATABASE_URL` — the Neon connection string
   - `JWT_SECRET` — a long random string (the blueprint generates one)
   - `CLOUDINARY_URL` — the Cloudinary API environment variable
3. Check `https://<your-api>.onrender.com/api/health` returns `{"ok":true}`.

Render's free plan sleeps after 15 minutes without traffic (Docker or not); the first request after that takes ~30–60 seconds. The app shows "Waking up the server…" while it waits. To keep it awake, have a free monitor such as cron-job.org or UptimeRobot open `/api/health` every 10 minutes.

### Run the Docker image locally

```bash
cd server
docker build -t au-expense-api .
docker run --rm --env-file .env -e DATABASE_URL=postgresql://postgres:postgres@host.docker.internal:5460/rides -p 4000:4000 au-expense-api
```

### 3. Frontend — Vercel or Netlify
- **Vercel:** Add New → Project → this repo → **Root Directory: `client`** (Vite and Bun are detected automatically from `bun.lock`).
- **Netlify:** Add new site → this repo → **Base directory: `client`** (build settings come from `client/netlify.toml`).

Set the environment variable `VITE_API_URL` to your Render URL (e.g. `https://ride-expenses-api.onrender.com`, no trailing slash), then deploy.

### 4. Done
The API accepts requests from any origin (CORS `*`), so there is nothing to connect on the backend side. Open the site on your phone and choose **Add to Home Screen**.

## API

All `/api/rides` routes need `Authorization: Bearer <token>`.

| Method | Path | |
|---|---|---|
| POST | `/api/auth/register` | `{ username, password }` → `{ token, user }` |
| POST | `/api/auth/login` | `{ username, password }` → `{ token, user }` |
| GET | `/api/auth/me` | current user `{ id, username }` |
| PUT | `/api/auth/username` | `{ username, currentPassword }` → `{ user }` |
| PUT | `/api/auth/password` | `{ currentPassword, newPassword }` → `{ ok: true }` |
| GET | `/api/rides?month=2026-12` | rides in a month |
| GET | `/api/rides?recent=50` | latest rides (for suggestions) |
| POST | `/api/rides/upload-signature` | signature for one direct Cloudinary upload |
| POST | `/api/rides` | `{ date, slot, ride, app, amount, note, screenshot? }` (screenshot = `{ publicId, version, signature }` from Cloudinary) |
| PUT | `/api/rides/:id` | same body; `screenshot` omitted = keep, `null` = remove |
| DELETE | `/api/rides/:id` | |
| GET | `/api/health` | `{ ok: true }` |
