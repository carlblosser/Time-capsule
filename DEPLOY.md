# DEPLOY.md — How to put the Time Capsule site live

## The honest short version

The app needs two things a host must provide: a Node.js server that stays
running, and disk space that **survives restarts** (that is where visitor
uploads and the entries list live).

- **Cheapest setup that actually works: Render, $7.25/month.**
  Starter instance ($7/mo, always on) + a 1 GB persistent disk ($0.25/mo).
- **Render's free tier alone does NOT work for this app.** Free web services
  cannot attach a persistent disk, and their filesystem is wiped every time
  the service spins down (after 15 idle minutes) or redeploys — every visitor
  upload would vanish. Do not deploy to the free tier expecting uploads to
  persist.
- **A $0 setup is possible but needs extra work** (Cloudflare R2, below).
  It is not built into this code yet.

## Recommended path: Render ($7.25/month)

### 1. Put the code on GitHub (free account)
```bash
cd time-capsule-deploy
git init
git add .
git commit -m "Time Capsule site"
# create an empty repo on github.com, then:
git remote add origin https://github.com/<your-username>/time-capsule.git
git push -u origin main
```
(`node_modules/`, `uploads/` and the live `data/capsules.json` are git-ignored
already; the 18 starter entries live in `data/seed.json` and the starter
photos in `public/seed/`, so they deploy with the code.)

### 2. Create the service on Render
1. Sign up at https://render.com (GitHub login works).
2. **New → Web Service → pick the `time-capsule` repo.**
3. Render sees the included `render.yaml` (a Blueprint) and fills in:
   - Build command: `npm install`
   - Start command: `node server.js`
   - Plan: **Starter ($7/mo)** — always on, no spin-down.
   - Disk: 1 GB mounted at `/var/data/time-capsule`.
   - Environment variables (already in `render.yaml`):
     `DATA_DIR=/var/data/time-capsule`,
     `UPLOAD_DIR=/var/data/time-capsule/uploads`.
4. Click **Create Web Service**. First deploy takes a few minutes.
5. You get a URL like `https://time-capsule.onrender.com`. Open it, check the
   map and the 18 starter entries, then test an upload — it should appear on
   the map immediately and still be there after a redeploy.

### 3. Add a custom domain (optional, ~$10–15/year)
- Buy a domain at Porkbun or Namecheap (a `.com` is roughly $10–15/year;
  Cloudflare Registrar sells at wholesale, about $10/year).
- In Render: service → **Settings → Custom Domain → Add** your domain.
- Render shows the DNS record to add at your registrar (a CNAME pointing at
  your `.onrender.com` address). Add it, wait for DNS to spread (minutes to
  a few hours). Render issues the HTTPS certificate automatically — free.

### What the $7.25/month covers, and its limits
- Starter: 0.5 CPU, 512 MB RAM, always on. Plenty for this site.
- 1 GB disk: holds the entries file plus visitor photos. At ~200–400 KB per
  uploaded photo, 1 GB holds roughly 2,500–5,000 photos. Raise the disk size
  later if needed ($0.25 per extra GB/month).
- 5 GB bandwidth/month included, then $0.15/GB. The map tiles come from
  OpenStreetMap, not from Render, so they don't count against this.
- No automatic backups on this plan. Back up the data now and then: in the
  Render dashboard, open a shell on the service and copy
  `/var/data/time-capsule` (the `capsules.json` file and the `uploads/`
  folder) somewhere safe.

## The $0 alternative: Render Free + Cloudflare R2 (extra work)

If the $7.25/month is a problem, the site can run for $0 like this:
- **Render Free web service ($0)** for the Node server. It sleeps after 15
  idle minutes and takes about a minute to wake up; that is the only
  downside visitors would notice.
- **Cloudflare R2 (free tier: 10 GB storage, 1M reads/month, no egress
  fees)** to hold uploads and the entries file, since Render Free has no
  disk that survives.
- **What it needs:** a Cloudflare account (free), an R2 bucket + API token,
  and a code change — the upload/store code would use R2's S3-compatible API
  instead of the local disk. That change is not in this build; it is roughly
  1–2 hours of development and needs the R2 credentials to test.
- Domain still ~$10–15/year if you want a custom name (optional — the free
  `.onrender.com` address works without one).

## Other hosts (not recommended for this project)
- **Fly.io** — about $2–3/month (small shared machine + 1 GB volume). Cheaper
  than Render, but setup needs `flyctl` and a Dockerfile (not included here).
- **A VPS (Hetzner ~€4/month, Oracle Cloud free tier)** — full control, but
  you become the server administrator (updates, security, backups).
- **Netlify / Vercel / GitHub Pages** — static-only hosts. They cannot run
  this Node server or store uploads, so they cannot host this app as built.

## Free services the app already uses (no accounts, no keys)
- **OpenStreetMap tiles** for the map — free for reasonable use, attribution
  is shown in the site footer.
- **Nominatim** for place search/geocoding — free, no key. The server sends
  a proper User-Agent and respects the 1-request-per-second usage policy.

## Before going public: photo permissions
- The five Levittown "old" photos come from Temple University Libraries'
  Evening Bulletin collection. Temple's rights statement says they are for
  private study, scholarship, and research — **ask Temple SCRC
  (scrc@temple.edu) for permission to publish them** before the site goes
  live, or swap those five old photos for public-domain/Wikimedia Commons
  alternatives. The other starter photos are public domain or CC-licensed
  with credits shown on each entry.
- The starter entries also flag, in their own text, the few "current" photos
  that show the nearby area rather than the exact spot (Stonybrook, Five
  Points, Levittown aerial). A local photo walk would fill those gaps.
