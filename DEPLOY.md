# DEPLOY.md — How to put the Time Capsule site live (approve-first edition)

## What changed in this rebuild (Dec 26, 2026)

- **Starts clean.** No seed/starter entries, no bundled photos. The site
  opens empty and fills up only with real uploads Carl approves.
- **Approve-first uploads.** Anything a visitor uploads is "pending" and
  invisible to the public until Carl approves it at **`/admin`**. Rejecting
  deletes the entry and its photos. There is no public edit/delete.
- **Admin key.** The review page is protected by an `ADMIN_KEY`
  environment variable (a password only Carl knows).
- Spam basics: image files only, 10 MB max per photo, 10 uploads/hour per
  visitor connection, and a hidden honeypot field for bots.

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

Carl already owns the domain **timecapsuleusa.org** (Porkbun, registered to
Dec 7, 2027), so no domain purchase is needed.

## Step 1 — Push this code to GitHub

The repo already exists: **github.com/carlblosser/Time-capsule**. This
rebuild needs to be committed and pushed there (Render deploys from GitHub).

⚠️ Heads-up from last time: the saved GitHub password did not match the
account. If sign-in fails, use GitHub's "Forgot password" reset with
carlblosser72@gmail.com before anything else. Same for Porkbun in Step 4 —
the saved Porkbun password also did not match; reset it there too if needed.

```bash
cd time-capsule-deploy
git add -A
git commit -m "Approve-first uploads, start clean (no seed photos)"
git push
```

(`node_modules/`, `uploads/` and the live `data/capsules.json` are
git-ignored; the site starts empty on the server and creates its own data
file on the persistent disk.)

## Step 2 — Create the service on Render

1. Sign in at https://render.com (GitHub login works).
2. **New → Blueprint** (or New → Web Service) and pick the
   `carlblosser/Time-capsule` repo. Render reads the included `render.yaml`
   and fills in:
   - Build command: `npm install`
   - Start command: `node server.js`
   - Plan: **Starter ($7/mo)** — always on, no spin-down.
   - Disk: 1 GB mounted at `/var/data/time-capsule`.
   - Environment variables: `DATA_DIR` and `UPLOAD_DIR` pointing at the
     disk, plus **`ADMIN_KEY`**, which Render prompts for because
     `render.yaml` marks it `sync: false` (the value is never stored in
     git).
3. **When prompted for `ADMIN_KEY`, type a long password only Carl knows**
   and save it somewhere safe (it is the key to the review page — see
   "Reviewing uploads" below). If the prompt is skipped, add it later under
   the service's **Environment** tab: key `ADMIN_KEY`, value = the password.
   Without it, `/admin` cannot approve anything.
4. Click **Create / Apply**. First deploy takes a few minutes.
5. You get a URL like `https://time-capsule.onrender.com`. Open it: the map
   should load with **zero places** and a "be the first" message. Test the
   full loop before sharing the link:
   - Upload a test photo through **+ Add your photos** — you should see
     "Thanks! Your photos were sent for review and will appear once
     approved." and the place should NOT appear on the site.
   - Go to `https://time-capsule.onrender.com/admin`, enter the admin key,
     approve the test entry — now it appears on the site.
   - Delete the test entry from the "On the site now" list on `/admin`.

## Step 3 — What the $7.25/month covers, and its limits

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

## Step 4 — Point timecapsuleusa.org at the site (Porkbun DNS)

1. In Render: service → **Settings → Custom Domain → Add** both
   `timecapsuleusa.org` and `www.timecapsuleusa.org`. Render shows the DNS
   records it wants (typically an A/ALIAS record for the bare domain and a
   CNAME for `www`, pointing at the `.onrender.com` address). Use the exact
   values Render displays.
2. Sign in at https://porkbun.com (username `carlblosser`). ⚠️ The saved
   Porkbun password did not match last time — if it fails again, use
   "Forgot password" and reset it with carlblosser72@gmail.com first.
3. Porkbun → **Domain Management → timecapsuleusa.org → DNS** (the DNS
   records editor). Delete any existing A/CNAME records for `@` and `www`
   that point elsewhere (e.g. Porkbun parking), then add the records Render
   gave you.
4. Wait for DNS to spread (minutes to a few hours). Render issues the HTTPS
   certificate automatically — free. The site is then live at
   **https://timecapsuleusa.org**, ready to link from Facebook.
5. Note: the domain's auto-renew is ON ($11.84/year, renews Dec 7, 2027).
   Leave it on now that the site is going live — that keeps the name his.

## Reviewing uploads (Carl's routine)

1. Go to **https://timecapsuleusa.org/admin** (bookmark it on the phone).
2. Enter the admin key. It is remembered only for that browser tab session.
3. **Waiting for review:** each upload shows both photos, the place, town,
   years, story, and who sent it. Big buttons:
   - **✓ Approve** — puts it on the site and map right away.
   - **✕ Reject** — deletes the entry and its photos for good.
4. **On the site now:** everything already approved, with a Delete button
   if something ever needs to come down.
5. Check the queue whenever Facebook folks say they uploaded — uploads do
   not appear (and nobody is notified) until approved, so a quick look
   every day or two keeps people happy.

## Free services the app already uses (no accounts, no keys)

- **OpenStreetMap tiles** for the map — free for reasonable use, attribution
  is shown in the site footer.
- **Nominatim** for place search/geocoding — free, no key. The server sends
  a proper User-Agent. If a place can't be found on the map, the upload is
  still accepted for review (it just gets no map pin, and the admin page
  flags that).

## The $0 alternative: Render Free + Cloudflare R2 (extra work, not built)

Render Free sleeps after 15 idle minutes and has no persistent disk, so
uploads would need to live in Cloudflare R2 (free tier: 10 GB). That needs a
code change to use R2's S3-compatible API instead of local disk — roughly
1–2 hours of development plus a Cloudflare account. Not in this build; the
$7.25/month Starter + disk is the recommended path.
