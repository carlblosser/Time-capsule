# Time Capsule

A community time capsule website: photos of old buildings and places that
are no longer there, beside photos of what stands there today — on a map of
the USA you can search by town, city, street, or building name.

**Approve-first edition (Dec 2026):** the site starts empty (no starter
entries or bundled photos), and nothing a visitor uploads appears until the
admin approves it.

- **Map:** Leaflet + OpenStreetMap tiles, pins for every approved place.
- **Search:** town/city, street, or building name (Nominatim geocoding).
- **Then & now:** drag the slider across each photo pair to compare.
- **Easy upload:** old photo (required), today's photo (optional), place
  name, town, state, and optional street/years/story/your name. Big buttons,
  photo previews, phone-friendly — built for visitors arriving from
  Facebook. Uploads are stored as **pending**.
- **Review queue:** `/admin`, protected by the `ADMIN_KEY` environment
  variable. Approve puts an entry on the site; reject deletes it and its
  photos. Approved entries can also be deleted there. No public edit/delete.
- **Spam basics:** images only, 10 MB per photo, 10 uploads/hour per
  connection, honeypot field.

## Run it locally

```bash
npm install
ADMIN_KEY=pick-a-password node server.js
# site:  http://localhost:3000
# admin: http://localhost:3000/admin
```

Node 18+ required. No database server needed. Entries live in
`data/capsules.json` (created empty on first run) and photos in `uploads/`;
point `DATA_DIR` / `UPLOAD_DIR` at a persistent disk in production.

## Deploy it live

See **DEPLOY.md**. Short version: Render Starter ($7/mo) + 1 GB persistent
disk ($0.25/mo) = **$7.25/month**, set `ADMIN_KEY` in the environment, then
point the already-owned domain **timecapsuleusa.org** (Porkbun DNS) at the
service. Render's free tier alone wipes uploads on every restart.

## Files

- `server.js` — Express server, JSON store, uploads (multer), moderation
  API, Nominatim proxy.
- `public/index.html`, `public/app.js`, `public/styles.css` — public site.
- `public/admin.html`, `public/admin.js` — review queue.
- `data/capsules.json` — live entries file (git-ignored; starts empty).
- `uploads/` — visitor-uploaded photos (git-ignored; lives on the disk).
- `render.yaml` — Render Blueprint (Starter + 1 GB disk + `ADMIN_KEY`
  prompt).
- `DEPLOY.md` — full hosting guide, DNS steps, and how to review uploads.
