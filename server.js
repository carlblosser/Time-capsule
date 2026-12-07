// Time Capsule — deployable server
// Node + Express + JSON file store + disk uploads.
// No database server needed; the JSON store + uploads folder live on disk.
// On hosts with a persistent disk (e.g. Render), point DATA_DIR at the disk
// and everything visitors upload survives restarts and redeploys.
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'capsules.json');
const SEED_FILE = path.join(DATA_DIR, 'seed.json');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOAD_DIR));

// ---- store (JSON file, atomic writes) ----
function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (e) { console.error('Could not read store, reseeding:', e.message); }
  let seed = [];
  try { seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')); } catch (e) { console.error('No seed file:', e.message); }
  saveStore(seed);
  return seed;
}
function saveStore(capsules) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(capsules, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
let capsules = loadStore();

// ---- uploads ----
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    cb(null, crypto.randomUUID() + ext);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only image files (jpg, png, webp, gif) are allowed.'));
  }
});
const photoFields = upload.fields([
  { name: 'oldPhoto', maxCount: 1 },
  { name: 'newPhoto', maxCount: 1 }
]);

// ---- geocoding (Nominatim, free, no key) ----
async function geocode(query) {
  const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(query);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'TimeCapsule/1.0 (community local-history site; contact via site admin)' }
  });
  if (!res.ok) return null;
  const results = await res.json();
  if (!results.length) return null;
  return {
    lat: parseFloat(results[0].lat),
    lon: parseFloat(results[0].lon),
    displayName: results[0].display_name
  };
}

// ---- API ----
app.get('/api/capsules', (req, res) => {
  const q = (req.query.q || '').toLowerCase().trim();
  let list = capsules;
  if (q) {
    list = capsules.filter(c =>
      [c.title, c.street, c.town, c.state, c.story].join(' ').toLowerCase().includes(q)
    );
  }
  res.json(list);
});

app.get('/api/capsules/:id', (req, res) => {
  const c = capsules.find(x => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  res.json(c);
});

// Map/search geocoding proxy (keeps the Nominatim User-Agent server-side).
app.get('/api/geocode', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Missing q' });
  try {
    const hit = await geocode(q);
    if (!hit) return res.json(null);
    res.json(hit);
  } catch (e) {
    res.status(502).json({ error: 'Geocoding failed: ' + e.message });
  }
});

app.post('/api/capsules', (req, res) => {
  photoFields(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    try {
      const b = req.body;
      const title = (b.title || '').trim();
      const town = (b.town || '').trim();
      if (!title || !town) return res.status(400).json({ error: 'Place/building name and town are required.' });
      if (!req.files || !req.files.oldPhoto) return res.status(400).json({ error: 'An old photo is required.' });

      let lat = parseFloat(b.lat);
      let lon = parseFloat(b.lon);
      if (!isFinite(lat) || !isFinite(lon)) {
        const query = [b.street, town, b.state, 'USA'].filter(Boolean).join(', ');
        const hit = await geocode(query).catch(() => null);
        if (hit) { lat = hit.lat; lon = hit.lon; }
      }
      if (!isFinite(lat) || !isFinite(lon)) {
        return res.status(400).json({ error: 'Could not find that place on the map. Check the street and town spelling.' });
      }

      const entry = {
        id: crypto.randomUUID(),
        title,
        street: (b.street || '').trim(),
        town,
        state: (b.state || '').trim(),
        lat, lon,
        oldYear: (b.oldYear || '').trim(),
        newYear: (b.newYear || '').trim(),
        oldPhoto: '/uploads/' + req.files.oldPhoto[0].filename,
        newPhoto: req.files.newPhoto ? '/uploads/' + req.files.newPhoto[0].filename : '',
        story: (b.story || '').trim(),
        creditOld: (b.creditOld || '').trim() || 'Uploaded by a visitor',
        creditNew: (b.creditNew || '').trim() || 'Uploaded by a visitor',
        sourceUrl: (b.sourceUrl || '').trim(),
        seed: false,
        createdAt: new Date().toISOString()
      };
      capsules.push(entry);
      saveStore(capsules);
      res.status(201).json(entry);
    } catch (e) {
      res.status(500).json({ error: 'Server error: ' + e.message });
    }
  });
});

app.put('/api/capsules/:id', (req, res) => {
  photoFields(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    const entry = capsules.find(x => x.id === req.params.id);
    if (!entry) return res.status(404).json({ error: 'Not found' });
    if (entry.seed) return res.status(403).json({ error: 'Starter entries cannot be edited.' });
    const b = req.body;
    for (const f of ['title', 'street', 'town', 'state', 'oldYear', 'newYear', 'story', 'creditOld', 'creditNew', 'sourceUrl']) {
      if (typeof b[f] === 'string' && b[f].trim() !== '') entry[f] = b[f].trim();
    }
    if (b.lat && b.lon && isFinite(parseFloat(b.lat)) && isFinite(parseFloat(b.lon))) {
      entry.lat = parseFloat(b.lat); entry.lon = parseFloat(b.lon);
    }
    if (req.files && req.files.oldPhoto) {
      deleteFile(entry.oldPhoto);
      entry.oldPhoto = '/uploads/' + req.files.oldPhoto[0].filename;
    }
    if (req.files && req.files.newPhoto) {
      deleteFile(entry.newPhoto);
      entry.newPhoto = '/uploads/' + req.files.newPhoto[0].filename;
    }
    saveStore(capsules);
    res.json(entry);
  });
});

app.delete('/api/capsules/:id', (req, res) => {
  const i = capsules.findIndex(x => x.id === req.params.id);
  if (i === -1) return res.status(404).json({ error: 'Not found' });
  if (capsules[i].seed) return res.status(403).json({ error: 'Starter entries cannot be deleted.' });
  const [removed] = capsules.splice(i, 1);
  deleteFile(removed.oldPhoto);
  deleteFile(removed.newPhoto);
  saveStore(capsules);
  res.json({ ok: true });
});

function deleteFile(publicPath) {
  if (!publicPath || !publicPath.startsWith('/uploads/')) return;
  try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(publicPath))); } catch (e) { /* already gone */ }
}

app.get('/health', (req, res) => res.json({ ok: true, capsules: capsules.length }));

app.listen(PORT, () => {
  console.log(`Time Capsule running on port ${PORT} (${capsules.length} entries)`);
});
