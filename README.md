# Time Capsule

A community time capsule website: photos of old buildings and places that
are no longer there, beside photos of what stands there today — on a map of
the USA you can search by town, city, street, or building name.

- **Map:** Leaflet + OpenStreetMap tiles, pins for every place.
- **Search:** town/city, street, or building name (Nominatim geocoding).
- **Then & now:** drag the slider across each photo pair to compare.
- **Uploads save:** anyone can add a place (old photo + current photo,
  name, street, town, years, story). Entries are stored on the server
  (`data/capsules.json` + `uploads/`) so every visitor sees them.
- **Edit/delete:** entries visitors added can be edited or deleted by anyone;
  the 18 starter entries are protected.
- **Starter content:** 18 real entries — 10 Bristol PA, 5 Levittown PA,
  plus Penn Station (NYC), Sutro Baths (San Francisco), and the Singer
  Building (NYC) — each with old + current photos, years, story, and a
  source credit. Starter photos are bundled in `public/seed/`.

## Run it locally

```bash
npm install
node server.js
# open http://localhost:3000
```

Node 18+ required. No database server needed.

## Deploy it live

See **DEPLOY.md**. Short version: Render Starter ($7/mo) + 1 GB persistent
disk ($0.25/mo) = **$7.25/month** is the cheapest setup where uploads
actually persist. Render's free tier alone wipes uploads on every restart.

## Files

- `server.js` — Express server, JSON store, uploads (multer), Nominatim proxy.
- `public/` — front end (`index.html`, `app.js`, `styles.css`) and starter
  photos (`public/seed/`).
- `data/seed.json` — the 18 starter entries (loaded on first run).
- `data/capsules.json` — the live entries file (created on first run;
  git-ignored).
- `uploads/` — visitor-uploaded photos (git-ignored; lives on the disk).
- `render.yaml` — Render Blueprint (Starter + 1 GB disk).
- `DEPLOY.md` — full hosting guide, costs, and the $0 alternative.
