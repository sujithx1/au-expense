# Ride Expenses

A tiny web app to log daily auto / cab rides (Rapido, Uber, Ola…) with the date, amount and payment screenshot, so you don't have to dig through payment history at the end of the month.

- No framework, no build step, no backend — just `index.html`, `style.css`, `app.js` (~40 KB total).
- Phone: card list grouped by day. Laptop: table with totals.
- Suggests **Morning** before 3 PM and **Evening** after, and remembers your last ride type, app and amounts.
- Screenshots are shrunk before saving so storage stays small.
- Export a month to CSV (opens in Excel / Google Sheets) for reimbursement.
- Works offline and can be installed to the home screen.

## Where the data lives

Everything is stored in your browser (IndexedDB) on that device. Nothing is uploaded.
Phone and laptop do **not** sync automatically — use **Backup → Download backup** and **Restore** to move data between devices, and keep a backup now and then.

## Run locally

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765

## Deploy (free)

Any static host works. Easiest options:

**GitHub Pages** (already on GitHub)
1. Push this repo to GitHub.
2. Repo → Settings → Pages → Source: *Deploy from a branch* → Branch: `main`, folder `/ (root)` → Save.
3. After a minute it's live at `https://<username>.github.io/au-expense/`.

**Vercel / Netlify / Cloudflare Pages**
Import the GitHub repo, leave the build command empty and the output folder as the root. Every push redeploys automatically.

After it's live, open the URL on your phone and choose **Add to Home Screen** (Safari share menu, or Chrome ⋮ menu) so it opens like an app.
