import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { auditWebsite } from './audit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const dataDir = process.env.DATA_DIR || path.join(root, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'auditor.sqlite'));
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    password_hash TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audits (
    id TEXT PRIMARY KEY, user_id INTEGER, hostname TEXT NOT NULL, url TEXT NOT NULL,
    score INTEGER NOT NULL, grade TEXT NOT NULL, report_json TEXT NOT NULL, created_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

const hashPassword = (password, salt = crypto.randomBytes(16).toString('hex')) =>
  `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
const verifyPassword = (password, stored) => {
  const [salt, expected] = stored.split(':');
  const actual = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(actual, Buffer.from(expected, 'hex'));
};

// Seeded demo account for the public portfolio demo. Change via env in production.
const demoEmail = process.env.DEMO_EMAIL || 'demo@edvaron.test';
const demoPassword = process.env.DEMO_PASSWORD || 'demo1234';
if (!db.prepare('SELECT id FROM users WHERE email = ?').get(demoEmail)) {
  db.prepare('INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)')
    .run(demoEmail, 'Demo User', hashPassword(demoPassword), new Date().toISOString());
}

const secret = process.env.AUTH_SECRET || 'dev-only-change-me';
if (process.env.NODE_ENV === 'production' && secret === 'dev-only-change-me') {
  throw new Error('Set AUTH_SECRET before running in production.');
}
const signToken = (user) => {
  const payload = Buffer.from(JSON.stringify({ sub: user.id, email: user.email, name: user.name, exp: Date.now() + 7 * 864e5 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
};
const readToken = (req) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const [payload, sig] = header.slice(7).split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
};

const app = express();
app.use(express.json({ limit: '32kb' }));
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  });
  next();
});
const rateBuckets = new Map();
const rateLimit = (limit, windowMs) => (req, res, next) => {
  const key = `${req.path}:${req.ip}`;
  const now = Date.now();
  const bucket = (rateBuckets.get(key) || []).filter(t => now - t < windowMs);
  if (bucket.length >= limit) return res.status(429).json({ error: 'Too many requests. Please wait a few minutes and try again.' });
  bucket.push(now); rateBuckets.set(key, bucket); next();
};

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'ai-visibility-auditor' }));

const dummyHash = hashPassword('not-a-real-password');
app.post('/api/auth/login', rateLimit(10, 10 * 60_000), (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').toLowerCase());
  const passwordOk = verifyPassword(String(password || ''), user?.password_hash || dummyHash);
  if (!user || !passwordOk) {
    return res.status(401).json({ error: 'Email or password is not correct.' });
  }
  res.json({ token: signToken(user), user: { email: user.email, name: user.name } });
});

app.post('/api/audits', rateLimit(20, 10 * 60_000), async (req, res) => {
  try {
    const report = await auditWebsite(req.body?.url);
    const user = readToken(req);
    const id = crypto.randomUUID();
    const saved = { id, ...report };
    db.prepare("DELETE FROM audits WHERE user_id IS NULL AND created_at < datetime('now', '-30 days')").run();
    db.prepare('INSERT INTO audits (id, user_id, hostname, url, score, grade, report_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, user?.sub || null, report.hostname, report.finalUrl, report.score, report.grade, JSON.stringify(saved), report.auditedAt);
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err.message || 'The audit could not be completed.' });
  }
});

app.get('/api/audits', (req, res) => {
  const user = readToken(req);
  if (!user) return res.status(401).json({ error: 'Sign in to see saved audits.' });
  const rows = db.prepare('SELECT id, hostname, url, score, grade, created_at FROM audits WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(user.sub);
  res.json({ audits: rows });
});

app.get('/api/audits/:id', (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: 'That report was not found.' });
  const row = db.prepare('SELECT report_json FROM audits WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'That report was not found.' });
  res.json(JSON.parse(row.report_json));
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'That API route was not found.' }));
app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request was not valid JSON.' });
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});
const dist = path.join(root, 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res, next) => req.path.startsWith('/api/') ? next() : res.sendFile(path.join(dist, 'index.html')));
}

const port = process.env.PORT || 4000;
if (process.env.NODE_ENV !== 'test') app.listen(port, () => console.log(`AI Visibility Auditor running on http://localhost:${port}`));
export default app;
