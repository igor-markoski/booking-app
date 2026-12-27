import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const COOKIE = 'session';
const SESSION_MS = 8 * 60 * 60 * 1000;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

const sha256 = (value) => createHash('sha256').update(value).digest();

function readToken(req) {
  for (const pair of (req.headers.cookie ?? '').split(';')) {
    const [name, value] = pair.trim().split('=');
    if (name === COOKIE) return value;
  }
  return null;
}

export function createAuth({ db, adminPassword, now }) {
  const failures = new Map();
  const cookieOptions = {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
  };

  function login(req, res) {
    const time = now().getTime();
    const record = failures.get(req.ip);
    if (record && time >= record.until) failures.delete(req.ip);
    const count = failures.get(req.ip)?.count ?? 0;

    if (count >= MAX_FAILURES) {
      return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    }

    const password = String(req.body?.password ?? '');
    if (!timingSafeEqual(sha256(password), sha256(adminPassword))) {
      failures.set(req.ip, { count: count + 1, until: time + LOCK_MS });
      return res.status(401).json({ error: 'Wrong password.' });
    }

    failures.delete(req.ip);
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(time);

    // Only a hash of the token is stored, so a leaked database can't be used to log in.
    const token = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)').run(
      sha256(token).toString('hex'),
      time + SESSION_MS,
    );
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS });
    res.json({ ok: true });
  }

  function logout(req, res) {
    const token = readToken(req);
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token).toString('hex'));
    }
    res.clearCookie(COOKIE, cookieOptions);
    res.json({ ok: true });
  }

  function requireAdmin(req, res, next) {
    const token = readToken(req);
    const session =
      token &&
      db
        .prepare('SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?')
        .get(sha256(token).toString('hex'), now().getTime());
    if (!session) return res.status(401).json({ error: 'Please log in.' });
    next();
  }

  return { login, logout, requireAdmin };
}
