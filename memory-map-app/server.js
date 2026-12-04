// Memory Map backend: Express + SQLite, photos stored as files on disk.
const express = require('express');
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data'); // put this on a persistent disk in production
const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const db = new Database(path.join(DATA, 'memorymap.db'));
db.pragma('journal_mode = WAL');
db.exec(`CREATE TABLE IF NOT EXISTS places (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  date TEXT,
  memory TEXT,
  photos TEXT NOT NULL DEFAULT '[]',   -- JSON array of "/uploads/<file>" paths
  created_at INTEGER NOT NULL
)`);

const app = express();

// Optional password (HTTP Basic). Set APP_PASSWORD and serve over HTTPS.
if (process.env.APP_PASSWORD) {
  const want = Buffer.from(process.env.APP_PASSWORD);
  app.use((req, res, next) => {
    const [, b64 = ''] = (req.headers.authorization || '').split(' ');
    const got = Buffer.from(Buffer.from(b64, 'base64').toString().split(':').slice(1).join(':'));
    if (got.length === want.length && crypto.timingSafeEqual(got, want)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Memory Map"').status(401).send('Password required');
  });
}

app.use(express.json({ limit: '30mb' })); // photos arrive as base64 data URLs
app.use('/uploads', express.static(UPLOADS));
app.use(express.static(path.join(__dirname, 'public')));

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// A new photo comes in as a data URL -> write it to disk.
// An existing photo comes in as "/uploads/<file>" -> keep it if the file exists.
function storePhoto(s) {
  if (typeof s !== 'string') return null;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(s);
  if (m) {
    const name = `${crypto.randomUUID()}.${EXT[m[1]]}`;
    fs.writeFileSync(path.join(UPLOADS, name), Buffer.from(m[2], 'base64'));
    return `/uploads/${name}`;
  }
  if (/^\/uploads\/[\w-]+\.(jpg|png|webp)$/.test(s) && fs.existsSync(path.join(DATA, s))) return s;
  return null;
}
const removeFiles = (list) => list.forEach((p) => fs.rm(path.join(DATA, p), { force: true }, () => {}));

const toPlace = (r) => ({ ...r, photos: JSON.parse(r.photos) });

function validate(b) {
  const name = String(b.name || '').trim().slice(0, 120);
  const lat = Number(b.lat), lon = Number(b.lon);
  if (!name) return { error: 'name is required' };
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return { error: 'invalid coordinates' };
  return {
    value: {
      name, lat, lon,
      date: String(b.date || '').slice(0, 60),
      memory: String(b.memory || '').slice(0, 10000),
      photos: Array.isArray(b.photos) ? b.photos.slice(0, 20) : [],
    },
  };
}

app.get('/api/places', (_req, res) => {
  res.json(db.prepare('SELECT id,name,lat,lon,date,memory,photos FROM places ORDER BY created_at').all().map(toPlace));
});

app.post('/api/places', (req, res) => {
  const { value, error } = validate(req.body);
  if (error) return res.status(400).json({ error });
  const id = crypto.randomUUID();
  const photos = value.photos.map(storePhoto).filter(Boolean);
  db.prepare('INSERT INTO places (id,name,lat,lon,date,memory,photos,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, value.name, value.lat, value.lon, value.date, value.memory, JSON.stringify(photos), Date.now());
  res.status(201).json({ id, ...value, photos });
});

app.put('/api/places/:id', (req, res) => {
  const old = db.prepare('SELECT photos FROM places WHERE id=?').get(req.params.id);
  if (!old) return res.status(404).json({ error: 'not found' });
  const { value, error } = validate(req.body);
  if (error) return res.status(400).json({ error });
  const photos = value.photos.map(storePhoto).filter(Boolean);
  db.prepare('UPDATE places SET name=?,lat=?,lon=?,date=?,memory=?,photos=? WHERE id=?')
    .run(value.name, value.lat, value.lon, value.date, value.memory, JSON.stringify(photos), req.params.id);
  removeFiles(JSON.parse(old.photos).filter((p) => !photos.includes(p))); // clean up removed photos
  res.json({ id: req.params.id, ...value, photos });
});

app.delete('/api/places/:id', (req, res) => {
  const old = db.prepare('SELECT photos FROM places WHERE id=?').get(req.params.id);
  if (!old) return res.status(404).json({ error: 'not found' });
  db.prepare('DELETE FROM places WHERE id=?').run(req.params.id);
  removeFiles(JSON.parse(old.photos));
  res.status(204).end();
});

app.listen(PORT, () => console.log(`Memory Map running on http://localhost:${PORT}`));
