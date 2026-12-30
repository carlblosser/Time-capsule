// Time Capsule — deployable server (approve-first edition, Dec 2026)
// Node + Express + JSON file store + disk uploads.
// Starts EMPTY: no seed entries. Visitor uploads are "pending" and stay
// invisible to the public until the admin approves them at /admin.
// On hosts with a persistent disk (e.g. Render), point DATA_DIR at the disk
// and everything visitors upload survives restarts and redeploys.
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

const app = express();
app.set('trust proxy', 1); // Render sits behind a proxy; req.ip = real visitor
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'capsules.json');
const VIEWS_FILE = path.join(DATA_DIR, 'views.json');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
const ADMIN_KEY = process.env.ADMIN_KEY || '';

// Email alert on each new upload (optional; set in Render > Environment):
// NOTIFY_EMAIL = where alerts go; SMTP_USER/SMTP_PASS = sending mailbox
// (for Gmail use an App Password); SITE_URL = public site address.
const NOTIFY_EMAIL = process.env.NOTIFY_EMAIL || '';
const SITE_URL = (process.env.SITE_URL || 'https://time-capsule-vim2.onrender.com').replace(/\/$/, '');
const mailer = (process.env.SMTP_USER && process.env.SMTP_PASS) ? nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT || '465', 10),
  secure: (process.env.SMTP_PORT || '465') === '465',
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
}) : null;

function notifyUpload(entry) {
  if (!mailer || !NOTIFY_EMAIL) return;
  const where = [entry.street, entry.town, entry.state].filter(Boolean).join(', ');
  mailer.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: NOTIFY_EMAIL,
    subject: 'Time Capsule: new photo to approve — ' + entry.title,
    text: 'Someone uploaded photos to Time Capsule and they are waiting for your approval.\n\n' +
      'Place: ' + entry.title + '\nWhere: ' + where + '\nFrom: ' + entry.creditOld + '\n\n' +
      'Review and approve here:\n' + SITE_URL + '/admin\n\n' +
      'You will need to enter your admin key.'
  }).catch(e => console.error('Upload email alert failed:', e.message));
}


fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOAD_DIR));

// ---- store (JSON file, atomic writes; empty on first run, no seeds) ----
function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      if (Array.isArray(data)) return data;
    }
  } catch (e) { console.error('Could not read store, starting empty:', e.message); }
  saveStore([]);
  return [];
}
function saveStore(capsules) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(capsules, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
let capsules = loadStore();
let views = loadViews();
function loadViews() { try { if (fs.existsSync(VIEWS_FILE)) { const v = JSON.parse(fs.readFileSync(VIEWS_FILE, 'utf8')); if (v && typeof v.total === 'number' && v.towns) return v; } } catch (e) {} return { total: 0, towns: {} }; }
function saveViews() { const tmp = VIEWS_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(views, null, 2)); fs.renameSync(tmp, VIEWS_FILE); }
const isApproved = c => c.status === 'approved';
const isPending = c => c.status === 'pending';

// ---- admin auth (ADMIN_KEY env var; header x-admin-key or ?key=) ----
function requireAdmin(req, res, next) {
  if (!ADMIN_KEY) return res.status(503).json({ error: 'Admin is not set up: ADMIN_KEY environment variable is missing on the server.' });
  const given = req.get('x-admin-key') || req.query.key || '';
  const a = Buffer.from(String(given));
  const b = Buffer.from(ADMIN_KEY);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Wrong admin key.' });
  }
  next();
}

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

function deleteFile(publicPath) {
  if (!publicPath || !publicPath.startsWith('/uploads/')) return;
  try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(publicPath))); } catch (e) { /* already gone */ }
}
function deleteUploaded(req) {
  if (!req.files) return;
  for (const field of Object.values(req.files)) {
    for (const f of field) { try { fs.unlinkSync(f.path); } catch (e) { /* gone */ } }
  }
}

// ---- simple rate limit: 10 uploads/hour/IP (in-memory) ----
const uploadLog = new Map(); // ip -> [timestamps]
function rateLimited(ip) {
  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;
  const hits = (uploadLog.get(ip) || []).filter(t => t > hourAgo);
  if (hits.length >= 60) { uploadLog.set(ip, hits); return true; }
  hits.push(now);
  uploadLog.set(ip, hits);
  return false;
}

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

// Known address corrections (typos / missing house numbers) so pins land
// on the actual building, not the town center.
const ADDRESS_FIXES = [
  { matchTitle: 'Art studio', street: '201 Cedar St' },
  { matchTitle: 'BRISTOL Theater', street: '120 Radcliffe St' }
];

// Backfill map pins for entries whose address lookup failed at upload, and
// re-pin entries whose address was corrected. Tries the street address
// first, then falls back to the town center so every approved place at
// least gets a pin on the map.
async function backfillPins() {
  let changed = false;
  for (const entry of capsules) {
    const fix = ADDRESS_FIXES.find(f => f.matchTitle === entry.title);
    if (fix && entry.street !== fix.street) {
      entry.street = fix.street;
      entry.lat = null;
      entry.lon = null;
      changed = true;
    }
    if (entry.lat != null && entry.lon != null) continue;
    const queries = [
      [entry.street, entry.town, entry.state, 'USA'].filter(Boolean).join(', '),
      [entry.town, entry.state, 'USA'].filter(Boolean).join(', ')
    ];
    for (const q of queries) {
      const hit = await geocode(q).catch(() => null);
      if (hit) { entry.lat = hit.lat; entry.lon = hit.lon; changed = true; break; }
    }
  }
  if (changed) saveStore(capsules);
}
backfillPins().catch(e => console.error('Pin backfill failed:', e.message));

// ---- public API (approved entries only) ----
app.get('/api/capsules', (req, res) => {
  const q = (req.query.q || '').toLowerCase().trim();
  let list = capsules.filter(isApproved);
  if (q) {
    // A town search shows only that town: "bristol" or "bristol pa" -> Bristol, PA only.
    const words = q.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
    const townMatches = list.filter(c => {
      const town = String(c.town || '').toLowerCase();
      const state = String(c.state || '').toLowerCase();
      return words.join(' ') === town || words.join(' ') === town + ' ' + state;
    });
    list = townMatches.length ? townMatches : list.filter(c =>
      [c.title, c.street, c.town, c.state, c.story].join(' ').toLowerCase().includes(q)
    );
  }
  res.json(list);
});

app.get('/api/capsules/:id', (req, res) => {
  const c = capsules.find(x => x.id === req.params.id && isApproved(x));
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

// Visitor upload -> pending review. Never public until approved.
app.post('/api/capsules', (req, res) => {
  if (rateLimited(req.ip)) {
    return res.status(429).json({ error: 'Too many uploads from this connection. Please try again in an hour.' });
  }
  photoFields(req, res, async (err) => {
    if (err) { deleteUploaded(req); return res.status(400).json({ error: err.message }); }
    try {
      const b = req.body || {};
      // Honeypot: real visitors never see/fill this field. Pretend success.
      if ((b.website || '').trim() !== '') {
        deleteUploaded(req);
        return res.status(201).json({ ok: true, status: 'pending' });
      }
      const title = (b.title || '').trim();
      const town = (b.town || '').trim();
      if (!title || !town) { deleteUploaded(req); return res.status(400).json({ error: 'Place/building name and town are required.' }); }
      if (!req.files || !req.files.oldPhoto) { deleteUploaded(req); return res.status(400).json({ error: 'An old photo is required.' }); }

      let lat = parseFloat(b.lat);
      let lon = parseFloat(b.lon);
      if (!isFinite(lat) || !isFinite(lon)) {
        const query = [b.street, town, b.state, 'USA'].filter(Boolean).join(', ');
        const hit = await geocode(query).catch(() => null);
        if (hit) { lat = hit.lat; lon = hit.lon; }
      }
      // If the place can't be found on the map, still accept the upload for
      // review (lat/lon null = no map pin) rather than turning people away.
      if (!isFinite(lat) || !isFinite(lon)) { lat = null; lon = null; }

      const credit = (b.credit || b.creditOld || '').trim() || 'Uploaded by a visitor';
      const entry = {
        id: crypto.randomUUID(),
        status: 'pending',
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
        creditOld: credit,
        creditNew: (b.creditNew || '').trim() || credit,
        sourceUrl: (b.sourceUrl || '').trim(),
        createdAt: new Date().toISOString()
      };
      capsules.push(entry);
      saveStore(capsules);
      notifyUpload(entry);
      res.status(201).json({ ok: true, status: 'pending', id: entry.id });
    } catch (e) {
      deleteUploaded(req);
      res.status(500).json({ error: 'Server error: ' + e.message });
    }
  });
});

// No public editing or deleting. (PUT/DELETE /api/capsules/:id removed.)

app.post('/api/views', (req, res) => { const town = String((req.body || {}).town || '').trim().slice(0, 80); const state = String((req.body || {}).state || '').trim().slice(0, 20); if (!town) { views.total += 1; } else { const match = capsules.find(c => isApproved(c) && String(c.town || '').toLowerCase() === town.toLowerCase() && (!state || String(c.state || '').toLowerCase() === state.toLowerCase())); if (!match) return res.json({ ok: true, counted: false }); const key = match.town + (match.state ? ', ' + match.state : ''); views.towns[key] = (views.towns[key] || 0) + 1; } try { saveViews(); } catch (e) {} res.json({ ok: true, counted: true }); });

// ---- admin API ----
app.get('/api/admin/pending', requireAdmin, (req, res) => {
  res.json(capsules.filter(isPending));
});
app.get('/api/admin/approved', requireAdmin, (req, res) => {
  res.json(capsules.filter(isApproved));
});

app.get('/api/admin/views', requireAdmin, (req, res) => { const towns = Object.entries(views.towns).map(([town, count]) => ({ town, count })).sort((a, b) => b.count - a.count); res.json({ total: views.total, towns }); });
app.post('/api/admin/:id/approve', requireAdmin, (req, res) => {
  const entry = capsules.find(x => x.id === req.params.id);
  if (!entry) return res.status(404).json({ error: 'Not found' });
  entry.status = 'approved';
  entry.approvedAt = new Date().toISOString();
  saveStore(capsules);
  res.json({ ok: true, entry });
});
app.post('/api/admin/approve-all', requireAdmin, (req, res) => {
  let count = 0;
  for (const entry of capsules) {
    if (entry.status === 'pending') {
      entry.status = 'approved';
      entry.approvedAt = new Date().toISOString();
      count++;
    }
  }
  if (count) saveStore(capsules);
  res.json({ ok: true, approved: count });
});
function removeEntry(id) {
  const i = capsules.findIndex(x => x.id === id);
  if (i === -1) return null;
  const [removed] = capsules.splice(i, 1);
  deleteFile(removed.oldPhoto);
  deleteFile(removed.newPhoto);
  saveStore(capsules);
  return removed;
}
app.post('/api/admin/:id/reject', requireAdmin, (req, res) => {
  if (!removeEntry(req.params.id)) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});
app.delete('/api/admin/:id', requireAdmin, (req, res) => {
  if (!removeEntry(req.params.id)) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});
app.post('/api/admin/:id/delete', requireAdmin, (req, res) => {
  if (!removeEntry(req.params.id)) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/health', (req, res) => res.json({
  ok: true,
  approved: capsules.filter(isApproved).length,
  pending: capsules.filter(isPending).length
}));

app.listen(PORT, () => {
  console.log(`Time Capsule running on port ${PORT} (${capsules.filter(isApproved).length} approved, ${capsules.filter(isPending).length} pending)`);
});
